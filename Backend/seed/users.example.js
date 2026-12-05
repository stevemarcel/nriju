import { validPassword } from "../utils/authSecurity.js";

// ? Require a local development password before the seed runner can delete data.
const requireSeedPassword = (key) => {
  const password = process.env[key];
  if (!validPassword(password)) {
    throw new Error(`${key} must contain at least 15 characters and at most 72 UTF-8 bytes.`);
  }
  return password;
};

// * Synthetic accounts only. Copy to users.js; the seed runner loads .env first.
// ! User.create() hashes these passwords through the User model's pre-save hook.
const users = [
  {
    name: "Demo Super Admin",
    email: "superadmin@example.test",
    password: requireSeedPassword("SEED_SUPER_ADMIN_PASSWORD"),
    avatar: "",
    avatarPublicId: "",
    role: "superAdmin",
    isVerified: true,
    phone: "",
  },
  {
    name: "Demo Admin",
    email: "admin@example.test",
    password: requireSeedPassword("SEED_ADMIN_PASSWORD"),
    avatar: "",
    avatarPublicId: "",
    role: "admin",
    isVerified: true,
    phone: "",
  },
  {
    name: "Demo Customer One",
    email: "customer1@example.test",
    password: requireSeedPassword("SEED_CUSTOMER_1_PASSWORD"),
    avatar: "",
    avatarPublicId: "",
    role: "customer",
    isVerified: true,
    phone: "",
  },
  {
    name: "Demo Customer Two",
    email: "customer2@example.test",
    password: requireSeedPassword("SEED_CUSTOMER_2_PASSWORD"),
    avatar: "",
    avatarPublicId: "",
    role: "customer",
    isVerified: true,
    phone: "",
  },
  {
    name: "Demo Customer Three",
    email: "customer3@example.test",
    password: requireSeedPassword("SEED_CUSTOMER_3_PASSWORD"),
    avatar: "",
    avatarPublicId: "",
    role: "customer",
    isVerified: true,
    phone: "",
  },
];

export default users;
