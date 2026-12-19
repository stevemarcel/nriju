import { PublicPageShell } from "../../components/public/PublicPageShell";
import ShowcasePolicyNotice from "../../components/public/ShowcasePolicyNotice";

const PRIVACY_SECTIONS = [
  {
    title: "Information we collect",
    body: "Account details include your name, email, optional phone number, profile image and saved addresses. Passwords are stored as hashes. The application also stores cart, wishlist, test order, review, notification and newsletter records, payment references and related test payment metadata. Security and activity records may include IP addresses and browser information.",
  },
  {
    title: "Google sign-in",
    body: "If you choose Google sign-in, Nriju receives your Google account identifier, verified email address, name and available profile image to create or authenticate your account. Profile images may be copied to Cloudinary or displayed from Google. We use Google account information for authentication, account management and security, not advertising. Nriju does not request access to your Gmail, Drive, contacts or calendar.",
  },
  {
    title: "How information is used",
    body: "Information supports the demonstration, account access, simulated shopping and fulfilment, security checks, receipts, transactional email and troubleshooting. Newsletter messages may be sent if you subscribe; you can unsubscribe using the link in those messages. Public product reviews may display your account name and review content.",
  },
  {
    title: "Service providers",
    body: "Render hosts the application, MongoDB Atlas stores its records, Cloudinary handles media, Brevo delivers emails, Google provides optional authentication and Paystack processes test payment requests. These providers may process information necessary for their respective services. Do not enter real card details or sensitive personal information in demonstration transactions.",
  },
  {
    title: "Security and retention",
    body: "The application uses HTTPS, password hashing, access controls and session protections. Account and demonstration records may remain in the database until removed for maintenance or in response to a verified request. Some security records, backups and provider-held records may be retained separately. No fixed deletion schedule is currently promised.",
  },
  {
    title: "Your choices and requests",
    body: "You can update supported account information and remove saved addresses or your profile image through your account. For access, correction, deletion or questions about your information, contact the project maintainer. Account deletion is handled by request rather than an automatic self-service control. Requests may require identity verification and are subject to applicable legal and security requirements.",
  },
];

const PrivacyPage = () => (
  <PublicPageShell
    eyebrow="Privacy"
    title="Privacy Policy"
    description="How the Nriju portfolio demonstration handles real account information."
    image="/assets/about/about-story.webp"
    compact
  >
    <section className="mx-auto max-w-4xl">
      <ShowcasePolicyNotice>
        Commercial activity is simulated, but account data, Google authentication and email delivery
        are real. Use fictional names for delivery recipients, fictional addresses and test payment
        details when exploring checkout.
      </ShowcasePolicyNotice>
      <div className="account-card space-y-6 sm:p-8">
        {PRIVACY_SECTIONS.map(({ title, body }) => (
          <section key={title}>
            <h2 className="mb-2 font-heading text-xl font-bold text-text">{title}</h2>
            <p className="text-sm leading-relaxed text-text-secondary">{body}</p>
          </section>
        ))}
        <section className="border-t border-border pt-6">
          <h2 className="mb-2 font-heading text-xl font-bold text-text">Privacy contact</h2>
          <p className="text-sm leading-relaxed text-text-secondary">
            Contact the project maintainer at{" "}
            <a href="mailto:just.stevemarcel@gmail.com" className="text-primary underline">
              just.stevemarcel@gmail.com
            </a>
            . Do not send passwords, reset links or payment credentials.
          </p>
          <p className="mt-4 text-xs text-text-secondary">Last updated: 19 December 2026.</p>
        </section>
      </div>
    </section>
  </PublicPageShell>
);

export default PrivacyPage;
