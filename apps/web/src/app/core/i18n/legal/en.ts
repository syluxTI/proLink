import { LEGAL_CONTACT, LEGAL_UPDATED_AT, type LegalLibrary } from './legal.types';

export const legalEn: LegalLibrary = {
  privacidade: {
    slug: 'privacidade',
    eyebrow: 'Privacy policy',
    title: 'What we keep, why, and for how long.',
    lead: 'LoopGate is a product by Sylux Technologies. This policy describes which data the service collects, what it is used for, and how you remove it.',
    updatedAt: LEGAL_UPDATED_AT,
    sections: [
      {
        heading: 'Who is responsible',
        paragraphs: [
          `LoopGate is operated by Sylux Technologies. For anything related to personal data, including the rights described in this policy, the contact is ${LEGAL_CONTACT}.`,
        ],
      },
      {
        heading: 'Data we collect from you',
        paragraphs: ['We only collect what the page needs to work and what the payment needs to be matched.'],
        bullets: [
          'Account: name, email address and profile photo, received from Google when you sign in. We never receive or store your Google password.',
          'Public page: username, texts, colors, images and links you register. All of it is public by definition — it is the content you choose to publish.',
          'Usage: a count of visits to your page and of clicks on each link, with the referrer and the browser agent. They feed the metrics in your dashboard.',
          'Approximate region: the country and region estimated from your IP address, used only to choose the language and formats of the interface. We do not cross this data with your account, nor store it alongside your registration.',
          'Billing: the plan you chose, the amount, the charge reference and the full name of the bank account holder you enter at checkout.',
          'Session: a strictly necessary first-party cookie that keeps you signed in. We use no advertising cookies and no third-party tracking cookies.',
        ],
      },
      {
        heading: 'How the payment is matched',
        paragraphs: [
          'Payment is made through Pix, straight into the Sylux account. We do not ask for, process or store credit card data.',
          'To unlock access automatically, a service of ours reads Sylux’s own inbox and processes only the transfer notices sent by the receiving bank. From each notice the system extracts the amount, the payer name and, when the bank sends it, the partially masked tax document, and compares them with the charge you opened.',
          'That service has read-only permission and acts exclusively on the Sylux inbox. Under no circumstances does it access your email, your bank account or your statement.',
        ],
      },
      {
        heading: 'What we use the data for',
        paragraphs: [],
        bullets: [
          'Keeping your public page online and your dashboard working.',
          'Matching your payment and unlocking the plan you bought.',
          'Sending transactional emails: subscription confirmation and receipt.',
          'Computing visit and click metrics for you.',
          'Presenting the interface in the language and formats of your region.',
          'Complying with legal, tax and accounting obligations.',
        ],
      },
      {
        heading: 'Who we share it with',
        paragraphs: [
          'We do not sell your data and we do not hand it over for advertising purposes. We only use the providers the service needs in order to exist: hosting and database infrastructure, the transactional email provider and the sign-in provider (Google), each handling only what is indispensable to its role.',
          'When you ask for an AI trailer, the text you write about that profile and the public data of the link are sent to the model provider only to produce the script. That call includes neither your email nor your billing data.',
          'When the approximate geolocation relies on an external IP lookup provider, we send it only the IP address of the request, with no identifier of your account.',
        ],
      },
      {
        heading: 'How long we keep it',
        paragraphs: [
          'Account and page data stay for as long as the account exists. When you delete the account from the dashboard, the page goes offline immediately, the links and the profile are erased and the registration is anonymized.',
          'Billing records and receipts are kept for the period required by tax law, even after the account is deleted.',
        ],
      },
      {
        heading: 'Your rights',
        paragraphs: [
          `Under the Brazilian General Data Protection Law (LGPD) you may confirm that processing exists, access your data, correct anything that is wrong, request portability, withdraw consent and ask for deletion. Most of it you can settle yourself in the dashboard; for the rest, write to ${LEGAL_CONTACT} and we answer within 15 days.`,
        ],
      },
      {
        heading: 'Security',
        paragraphs: [
          'Traffic is always served over HTTPS. The session uses a short-lived access token kept only in the browser memory and an opaque refresh token in an httpOnly cookie, with rotation and reuse detection.',
        ],
      },
      {
        heading: 'Changes to this policy',
        paragraphs: [
          'If this policy changes in a relevant way, we notify you at your registered email before the change takes effect. The date of the last revision always sits at the top of this page.',
        ],
      },
    ],
  },
  termos: {
    slug: 'termos',
    eyebrow: 'Terms of service',
    title: 'The rules of the service, in plain language.',
    lead: 'By creating a LoopGate account you agree to the terms below. They apply between you and Sylux Technologies.',
    updatedAt: LEGAL_UPDATED_AT,
    sections: [
      {
        heading: 'What the service does',
        paragraphs: [
          'LoopGate hosts a public page with your links, at a unique address in the form loopgate.sylux.com.br/yourname. You edit the content from the dashboard and the page is reachable by anyone who has the address.',
        ],
      },
      {
        heading: 'Account',
        paragraphs: [
          'The account is created through Google sign-in and is personal. You are responsible for the content you publish and for keeping access to your sign-in provider secure. You must be 18 or older, or have authorization from whoever is responsible for you.',
        ],
      },
      {
        heading: 'Plans and prices',
        paragraphs: ['The current amounts are:'],
        bullets: [
          'Trial: BRL 0.00 for 30 days, with the public page online for the whole period.',
          'Monthly: BRL 27.00 per month.',
          'Annual: BRL 270.00 per year, with extended customization. Paid traffic credit is not a fixed allowance: it is earned through the referral programme described on the pricing page and in the dashboard.',
        ],
      },
      {
        heading: 'Currency and international billing',
        paragraphs: [
          'Prices are charged in Brazilian reais (BRL) and payment is made through Pix, regardless of the country you are in. The interface may display the amounts using your region’s number formatting, but the transaction currency remains the real: there is no automatic conversion and no charge in another currency.',
        ],
      },
      {
        heading: 'Payment and unlocking',
        paragraphs: [
          'Payment is made through Pix. When you open the charge you enter the full name of the holder of the account that will make the transfer: it is by that name, together with the exact amount and the timestamp, that the system recognizes the payment and unlocks the plan automatically.',
          `If the name you entered does not match the payer, or if the amount differs, the automatic unlock does not happen and the check becomes manual. In that case write to ${LEGAL_CONTACT} with the receipt.`,
          'Every charge has a validity window shown on screen. After it closes, simply generate a new one.',
        ],
      },
      {
        heading: 'Renewal and cancellation',
        paragraphs: [
          'There is no automatic recurring charge: because payment is made through Pix, each period is paid by you actively. To continue, just pay again before the period ends.',
          'Not renewing is how you cancel, and there is no penalty. At the end of the paid period, creating new profiles and generating AI trailers are locked; the public page stays online.',
        ],
      },
      {
        heading: 'Refund',
        paragraphs: [
          'Under the Brazilian Consumer Protection Code, you may withdraw within 7 calendar days of the payment and get the full amount back, with no need to justify it. After that period, we refund proportionally to the unused time if the service was unavailable through our fault.',
        ],
      },
      {
        heading: 'Acceptable use',
        paragraphs: ['Your page may not be used for:'],
        bullets: [
          'Illegal content, content inciting violence or discrimination, or sexual material involving minors.',
          'Fraud, phishing, malware distribution or impersonating another person or organization.',
          'Infringement of third-party copyright or trademarks.',
          'Overloading the infrastructure in an automated way.',
        ],
      },
      {
        heading: 'Suspension',
        paragraphs: [
          'We may suspend or terminate an account that breaches acceptable use, preferably after a warning. In serious cases or under a court order, suspension is immediate. If we terminate on our own initiative through no fault of yours, we refund the proportional part already paid.',
        ],
      },
      {
        heading: 'Availability',
        paragraphs: [
          'We work to keep the service online, but we do not promise uninterrupted availability. Scheduled maintenance is announced in advance whenever possible. Outages caused by third parties, such as infrastructure and sign-in providers, are outside our direct control.',
        ],
      },
      {
        heading: 'Content and ownership',
        paragraphs: [
          'What you publish stays yours. You grant us only the license needed to host and display that content on your page. The software, the brand and the design of LoopGate and Sylux remain ours.',
        ],
      },
      {
        heading: 'Changes to these terms',
        paragraphs: [
          'Relevant changes, price changes included, are announced at your registered email at least 30 days in advance. A new price only applies to periods bought after the announcement.',
        ],
      },
      {
        heading: 'Governing law',
        paragraphs: [
          'These terms follow Brazilian law. The courts of the consumer’s domicile are elected to settle any dispute.',
        ],
      },
    ],
  },
};
