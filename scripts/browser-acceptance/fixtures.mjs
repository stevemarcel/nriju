import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import Category from "../../Backend/models/Category.js";
import Coupon from "../../Backend/models/Coupon.js";
import Order from "../../Backend/models/Order.js";
import Notification from "../../Backend/models/Notification.js";
import Payment from "../../Backend/models/Payment.js";
import PickupLocation from "../../Backend/models/PickupLocation.js";
import Product from "../../Backend/models/Product.js";
import Setting from "../../Backend/models/Setting.js";
import User from "../../Backend/models/User.js";
import { addStockBatch, deductStockFIFO } from "../../Backend/services/inventoryService.js";
import { issueHandoffOtp } from "../../Backend/services/handoffOtpService.js";
import { issuePaymentReceipt } from "../../Backend/services/paymentReceiptService.js";
import {
  encryptSeed,
  newRecoveryCodes,
  newSeed,
  recoveryHash,
} from "../../Backend/utils/staffAuthenticatorCrypto.js";

// * Stable fixture identities; passwords are generated per run and remain in memory only.
const FIXTURE_USERS = {
  customer: {
    name: "QA Customer",
    email: "customer.browser-qa@example.test",
    role: "customer",
  },
  admin: {
    name: "QA Administrator",
    email: "admin.browser-qa@example.test",
    role: "admin",
  },
  unenrolledAdmin: {
    name: "QA Enrollment Administrator",
    email: "enrollment-admin.browser-qa@example.test",
    role: "admin",
    authenticatorReady: false,
  },
  superAdmin: {
    name: "QA Super Administrator",
    email: "super-admin.browser-qa@example.test",
    role: "superAdmin",
  },
  courier: {
    name: "QA Courier",
    email: "courier.browser-qa@example.test",
    role: "courier",
  },
  pickupStaff: {
    name: "QA Pickup Staff",
    email: "pickup.browser-qa@example.test",
    role: "pickupStaff",
  },
};

// * Synthetic settings required by storefront, checkout and handoff policies.
const FIXTURE_SETTINGS = [
  { key: "business_name", value: "Nriju Browser QA" },
  { key: "business_phone", value: "+234 800 000 0099" },
  { key: "business_email", value: "browser-qa@example.test" },
  { key: "business_address", value: "Synthetic QA Address, Lagos" },
  { key: "delivery_fee_own", value: 250000 },
  { key: "delivery_fee_thirdparty", value: 400000 },
  { key: "delivery_fee_increment_per_5000", value: 50000 },
  { key: "vat_rate_basis_points", value: 750 },
  { key: "pay_on_delivery_enabled", value: true },
  { key: "pay_on_delivery_max_order_kobo", value: 5000000 },
  { key: "handoff_otp_expiry_minutes", value: 60 },
  { key: "pickup_available", value: true },
  { key: "pickup_instructions", value: "Synthetic browser acceptance pickup instructions." },
  { key: "opening_hours", value: "Mon - Sat, 8am - 8pm" },
];

// ? Generate a unique temporary password without persisting it to artifacts.
const temporaryPassword = (label) => `Nriju-QA-${label}-${randomBytes(18).toString("base64url")}!`;

// ? Build a valid enrolled authenticator record for administrative fixtures.
const staffAuthenticator = (userId, encryptionKey) => {
  const recoveryCodes = newRecoveryCodes();
  return {
    encryptedSecret: encryptSeed(newSeed(), userId, Buffer.from(encryptionKey, "hex")),
    recoveryHashes: recoveryCodes.map((code) => recoveryHash(code, userId)),
    lastStep: -1,
  };
};

// ? Create one verified synthetic user with the requested role and security state.
const createUser = async ({ alias, definition, pickupLocation, encryptionKey }) => {
  const { authenticatorReady = true, ...profile } = definition;
  const password = temporaryPassword(alias);
  const userId = new mongoose.Types.ObjectId();
  const isAdministrator = ["admin", "superAdmin"].includes(profile.role);
  const user = await User.create({
    _id: userId,
    ...profile,
    password,
    passwordConfigured: true,
    isVerified: true,
    isActive: true,
    staffAuthenticatorReady: isAdministrator && authenticatorReady,
    ...(isAdministrator && authenticatorReady
      ? { staffAuthenticator: staffAuthenticator(String(userId), encryptionKey) }
      : {}),
    ...(profile.role === "pickupStaff" ? { pickupLocationIds: [pickupLocation._id] } : {}),
    ...(profile.role === "customer"
      ? {
          phone: "08000000001",
          addresses: [
            {
              label: "home",
              name: profile.name,
              phone: "08000000001",
              line1: "1 Synthetic Acceptance Street",
              city: "Ikeja",
              state: "Lagos",
              isDefault: true,
            },
          ],
        }
      : {}),
  });

  return {
    user,
    credential: { email: profile.email, password },
  };
};

// ? Populate a fresh acceptance database with reusable synthetic records.
const createBrowserAcceptanceFixtures = async ({ encryptionKey }) => {
  const pickupLocation = await PickupLocation.create({
    name: "QA Pickup Centre",
    code: "QA-IKEJA",
    addressLine: "10 Synthetic Pickup Road",
    city: "Ikeja",
    state: "Lagos",
    landmark: "Acceptance Test Landmark",
    phone: "+234 800 000 0010",
    openingHours: "Mon - Sat, 8am - 8pm",
    instructions: "Synthetic records only.",
    coordinates: { latitude: 6.6018, longitude: 3.3515 },
    isActive: true,
    sortOrder: 1,
  });

  const users = {};
  const credentials = {};
  for (const [alias, definition] of Object.entries(FIXTURE_USERS)) {
    const created = await createUser({
      alias,
      definition,
      pickupLocation,
      encryptionKey,
    });
    users[alias] = created.user;
    credentials[alias] = created.credential;
  }

  const category = await Category.create({
    name: "Browser QA Meals",
    description: "Synthetic category for isolated browser acceptance.",
    isActive: true,
    sortOrder: 1,
  });

  const productDrafts = [
    {
      openingStock: 25,
      name: "QA Jollof Bowl",
      description: "Synthetic prepared meal for browser acceptance.",
      price: 450000,
      costPrice: 180000,
      unit: "bowl",
      productType: "cooked",
      category: category._id,
      tags: ["browser-qa", "meal"],
      isActive: true,
      isFeatured: true,
      createdBy: users.admin._id,
    },
    {
      openingStock: 25,
      name: "QA Plantain Pack",
      description: "Synthetic packaged food for browser acceptance.",
      price: 175000,
      costPrice: 60000,
      unit: "pack",
      productType: "packaged",
      category: category._id,
      tags: ["browser-qa", "snack"],
      isActive: true,
      isFeatured: true,
      createdBy: users.admin._id,
    },
    {
      openingStock: 0,
      name: "QA Unavailable Moi Moi",
      description: "Synthetic unavailable product for browser acceptance.",
      price: 225000,
      costPrice: 90000,
      unit: "pack",
      productType: "cooked",
      category: category._id,
      tags: ["browser-qa", "unavailable"],
      isActive: true,
      isFeatured: false,
      createdBy: users.admin._id,
    },
  ];
  const products = [];
  for (const { openingStock, ...productDraft } of productDrafts) {
    const product = await Product.create(productDraft);
    if (openingStock > 0) {
      await addStockBatch({
        productId: product._id,
        quantity: openingStock,
        unitCost: product.costPrice,
        batch: `QA-${product.slug.toUpperCase()}-OPENING`,
        supplier: "Synthetic QA Supplier",
        location: "QA Store",
        reason: "Browser acceptance opening stock",
        performedBy: users.admin._id,
      });
    }
    products.push(product);
  }

  const coupon = await Coupon.create({
    code: "BROWSERQA10",
    type: "percent",
    value: 10,
    minOrder: 100000,
    maxDiscount: 100000,
    expiryDate: new Date("2099-12-31T23:59:59.000Z"),
    usageLimit: 100,
    applicableCategories: [category._id],
    isActive: true,
  });

  await Setting.insertMany(FIXTURE_SETTINGS);

  const orderId = new mongoose.Types.ObjectId();
  const session = await mongoose.startSession();
  let order;
  let payment;
  let expiredHandoffOrder;
  try {
    await session.withTransaction(async () => {
      const allocation = await deductStockFIFO(products[0]._id, 1, session, {
        reason: "Browser acceptance fixture order",
        referenceType: "order",
        referenceId: orderId,
        referenceLabel: "NRJ-2099-01-0001",
        performedBy: users.customer._id,
      });
      const orderRows = await Order.create(
        [
          {
            _id: orderId,
            orderNumber: "NRJ-2099-01-0001",
            user: users.customer._id,
            items: [
              {
                product: products[0]._id,
                name: products[0].name,
                price: products[0].price,
                quantity: 1,
                stockAllocations: allocation.allocations,
                costOfGoodsSold: products[0].costPrice,
              },
            ],
            shippingAddress: users.customer.addresses[0].toObject(),
            deliveryMethod: "own",
            deliveryFee: 250000,
            subtotal: products[0].price,
            discount: 0,
            vatRateBasisPoints: 750,
            vatAmount: 33750,
            total: 733750,
            status: "confirmed",
            paymentMethod: "paystack",
            paymentStatus: "paid",
            paymentRef: "qa-browser-payment-0001",
          },
        ],
        { session },
      );
      order = orderRows[0];
      const paymentRows = await Payment.create(
        [
          {
            order: order._id,
            paystackRef: order.paymentRef,
            provider: "paystack",
            amount: order.total,
            requestedAmount: order.total,
            chargedAmount: order.total,
            gatewayFee: 0,
            customerFee: 0,
            status: "success",
            paidAt: new Date("2026-01-15T12:00:00.000Z"),
            gatewayStatus: "success",
            gatewayDomain: "test",
            customerEmail: users.customer.email,
            metadata: { fixture: "browser-acceptance" },
          },
        ],
        { session },
      );
      payment = paymentRows[0];
      await issuePaymentReceipt(order, payment, session);

      const expiredOrderId = new mongoose.Types.ObjectId();
      const expiredAllocation = await deductStockFIFO(products[0]._id, 1, session, {
        reason: "Browser acceptance expired handoff fixture",
        referenceType: "order",
        referenceId: expiredOrderId,
        referenceLabel: "NRJ-2099-01-0002",
        performedBy: users.admin._id,
      });
      const expiredRows = await Order.create(
        [
          {
            _id: expiredOrderId,
            orderNumber: "NRJ-2099-01-0002",
            user: users.customer._id,
            items: [
              {
                product: products[0]._id,
                name: products[0].name,
                price: products[0].price,
                quantity: 1,
                stockAllocations: expiredAllocation.allocations,
                costOfGoodsSold: products[0].costPrice,
              },
            ],
            shippingAddress: users.customer.addresses[0].toObject(),
            deliveryMethod: "own",
            deliveryFee: 250000,
            subtotal: products[0].price,
            discount: 0,
            vatRateBasisPoints: 750,
            vatAmount: 33750,
            total: 733750,
            status: "on_the_way",
            assignedCourier: users.courier._id,
            courierAssignedAt: new Date(Date.now() - 10 * 60_000),
            paymentMethod: "paystack",
            paymentStatus: "paid",
            paymentRef: "qa-browser-payment-expired-handoff",
          },
        ],
        { session },
      );
      expiredHandoffOrder = expiredRows[0];
      issueHandoffOtp(expiredHandoffOrder, 15);
      expiredHandoffOrder.handoffOtpGeneratedAt = new Date(Date.now() - 2 * 60_000);
      expiredHandoffOrder.handoffOtpExpiresAt = new Date(Date.now() - 60_000);
      await expiredHandoffOrder.save({ session });
    });
  } finally {
    await session.endSession();
  }

  await Notification.create({
    user: users.customer._id,
    type: "review",
    eventKey: `review-reminder:${order._id}:browser-qa`,
    title: "Tell us about your order",
    message: "Review your completed browser acceptance order.",
    link: `/account/orders?action=review&order=${order._id}`,
    entityType: "order",
    entityId: order._id,
  });

  return {
    credentials,
    records: {
      users,
      category,
      products,
      pickupLocation,
      coupon,
      order,
      expiredHandoffOrder,
      payment,
    },
    summary: {
      users: Object.keys(users).length,
      categories: 1,
      products: products.length,
      pickupLocations: 1,
      settings: FIXTURE_SETTINGS.length,
      coupons: 1,
      orders: 2,
      payments: 1,
    },
  };
};

export { createBrowserAcceptanceFixtures };
