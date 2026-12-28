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
          'Device location: while you are signed in, the browser asks for permission to share your location. If you allow it, we keep the latitude, longitude, accuracy and date of each visit in a history linked to your account, limited to the 100 most recent entries. If you decline, nothing is recorded and the service works normally; the permission can be revoked at any time in your browser settings.',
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
          'When you ask for an AI trailer, the text you write about that profile and the public data of the link are sent to the model provider only to produce the script. That call includes neither your email nor your billing data. The same applies to the ad copy when you allow it to be written with AI: the model provider receives the name, headline, bio and networks of your page, plus the campaign briefing.',
          'When you buy paid traffic, we send Google and Meta the creative, the ad copy, your page address and the targeting criteria from the briefing. Your email and payment details are not sent. The serving metrics we receive back are associated with your campaign in the dashboard.',
          'To display prices in your region’s currency, we query a public exchange-rate provider. That query is made by our server, with none of your data.',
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
    eyebrow: 'Terms of service and advertising',
    title: 'The rules of the service and of paid advertising, in plain language.',
    lead: 'By creating a LoopGate account you agree to the terms below. They apply between you and Sylux Technologies and cover both your public page and the paid traffic you can buy from the dashboard.',
    updatedAt: LEGAL_UPDATED_AT,
    sections: [
      {
        heading: 'What the service does',
        paragraphs: [
          'LoopGate hosts a public page with your links, at a unique address in the form loopgate.sylux.com.br/yourname. You edit the content from the dashboard and the page is reachable by anyone who has the address.',
          'Optionally, you can buy paid traffic: Sylux produces a creative from your page and runs ads that lead to it on Google Ads, YouTube, Instagram and Facebook, using prepaid credit. The rules for that part are in the sections from "Paid traffic" onwards.',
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
          'Trial: BRL 0.00 for 7 days, with the public page online for the whole period.',
          'Monthly: BRL 27.00 per month.',
          'Annual: BRL 270.00 per year, with extended customization. Paid traffic credit is not a fixed allowance: it is earned through the referral programme described on the pricing page and in the dashboard.',
          'Standalone traffic credit: packs from BRL 20.00, described in the "Traffic credit" section.',
        ],
      },
      {
        heading: 'Currency and how amounts are displayed',
        paragraphs: [
          'All prices are set and charged in Brazilian reais (BRL), and payment is made through Pix, regardless of the country you are in.',
          'When the interface is in another language, amounts may be shown converted to your region’s currency, from the real, at the day’s rate with the US dollar as reference. That conversion is informational only, moves with the exchange rate and may differ from what your bank applies. The binding amount is the exact figure in reais shown on the payment screen. There is no charge in another currency.',
        ],
      },
      {
        heading: 'Payment and unlocking',
        paragraphs: [
          'Payment is made through Pix. When you open the charge you enter the full name of the holder of the account that will make the transfer: it is by that name, together with the exact amount and the timestamp, that the system recognizes the payment and unlocks the plan or the credit automatically. That check is done by a service of ours that reads the transfer notices the receiving bank sends to Sylux itself.',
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
        heading: 'Plan refunds',
        paragraphs: [
          'Under the Brazilian Consumer Protection Code, you may withdraw from a plan within 7 calendar days of the payment and get the full amount back, with no need to justify it. After that period, we refund proportionally to the unused time if the service was unavailable through our fault. Refunds of traffic credit follow their own rule, in the "Traffic credit" section.',
        ],
      },
      {
        heading: 'Paid traffic: who advertises and how it works',
        paragraphs: [
          'In paid traffic, the advertiser before the platforms is Sylux: the ad accounts, the billing with Google and Meta and the responsibility for serving are ours. You buy credit, fill in a briefing in the dashboard, authorize us to advertise on behalf of your brand, and we create, configure and monitor the campaign.',
          'Every campaign is reviewed by us before going live. We may ask for changes or decline a campaign, in which case the reserved credit returns in full to your balance.',
        ],
      },
      {
        heading: 'Traffic credit',
        paragraphs: [
          'Credit is an internal balance in reais, used only to buy campaigns on LoopGate. It comes in two ways: by buying packs through Pix, from BRL 20.00, and through the referral programme, when someone you referred subscribes.',
          'Credit does not expire, earns no interest, cannot be transferred between accounts and cannot be converted into money, except in the refund cases described below.',
          'When you submit a campaign for review, its amount leaves your available balance and is reserved. If the campaign is declined, withdrawn from the queue by you, or ended before consuming everything, the unspent part returns to the available balance. What has already been served is consumed for good.',
          'Cash refunds: purchased credit that has not yet been reserved or spent can be refunded in full if you ask within 7 calendar days of the purchase. After that period, or once it has been reserved in a campaign, the credit remains available in your balance, with no expiry, but is not refunded in cash. Credit earned through referrals is never converted into money.',
        ],
      },
      {
        heading: 'How the campaign amount is allocated',
        paragraphs: [
          'The amount of each campaign is split in two. One part goes to buying media on the ad platforms. The other pays Sylux for producing the creative and for configuring, reviewing and monitoring the campaign.',
          'The current split is 50% for media and 50% for the service. It applies to campaigns submitted from the date of this revision and may change with 30 days’ notice by email; campaigns already submitted keep the split in force on the submission date.',
          'The reach estimate shown in the dashboard (currently about 150 people per real) is calculated on the total campaign amount from market averages. It is a projection, not a promise: actual reach depends on each platform’s auction, the audience, the period and the creative.',
        ],
      },
      {
        heading: 'Creative, script and ad copy',
        paragraphs: [
          'The creative is a video trailer generated automatically from what you set up on your page: name, texts, images, links and the script produced with artificial intelligence or by our local generator. You see and approve the trailer in the dashboard before submitting the campaign.',
          'Platforms require fixed durations. The approved script is therefore automatically adjusted to 6, 15 or 30 seconds, which may shorten, lengthen or remove scenes from the middle of the video; the first and last scenes are never removed. These adjustments, and any others needed to meet the platforms’ technical or policy requirements, are made without prior or subsequent notice to you. If you want to check the result, the updated trailer is always visible in the dashboard.',
          'If you do not write the ad copy and tick the option that allows LoopGate to write it, it is generated by artificial intelligence from your profile and briefing, with automatic validation against the platforms’ policies. That copy may also be generated or adjusted without notice. If you write your own copy, it is used as sent.',
        ],
      },
      {
        heading: 'Authorization, content and responsibility',
        paragraphs: [
          'Before submitting a campaign you record, in the dashboard, three separate consents: the authorization for us to advertise on behalf of your brand, the declaration that you hold the rights to the materials you sent, and the acknowledgement of how the budget is used. The wording of these consents is versioned; when it changes, we ask for a new consent.',
          'You are responsible for the content of your page and of the materials you send, including third-party copyright, trademark and image rights, and for claims arising from them. Sylux is responsible for the technical execution of the campaign.',
          'We do not restrict market segments: we serve any lawful line of business. The platforms, however, have their own policies and may decline, limit or interrupt ads on certain topics, such as health, finance, gambling and adult content, or require certifications. If a platform declines your campaign, we tell you why and the unspent part of the credit returns to your balance; the cost of the creative already produced is not refunded.',
          'The uses described in the "Acceptable use" section remain forbidden for both pages and ads.',
        ],
      },
      {
        heading: 'Review, serving and monitoring',
        paragraphs: [
          'After submission, the campaign is reviewed by a person at Sylux and, if approved, scheduled for the period you chose. Serving starts at 0:00 and ends at 23:59 in the time zone set on the campaign, subject to the platforms’ own approval times.',
          'You can pause and resume the campaign from the dashboard. The campaign ends when the period is over or when the media budget is consumed, whichever comes first, and whatever is left returns to your balance.',
          'The impressions, reach, clicks and spend figures shown in the dashboard come from the platforms and are synchronized throughout the day; they may lag by a few hours and receive small retroactive adjustments made by the platforms themselves.',
        ],
      },
      {
        heading: 'What we do not guarantee',
        paragraphs: [
          'We do not guarantee reach, views, clicks, followers, sales, conversions or any commercial result. We do not guarantee that a platform will approve an ad, nor approval times, nor the continuous availability of the platforms and ad accounts, which may suspend or limit serving at their own discretion.',
          'If an approved campaign cannot go live because of us, we return the full reserved amount to your balance, including the service part.',
        ],
      },
      {
        heading: 'Data sent to the ad platforms',
        paragraphs: [
          'To serve ads we send Google and Meta the creative, the ad copy, your page address and the targeting criteria from the briefing (place, language, age range and interests). We do not send your email or your payment details.',
          'If you enable the tracking options in the briefing, your page starts loading the tags you specify (such as Google Analytics, Google Ads or the Meta Pixel), and its visitors become subject to those platforms’ privacy policies. Without that activation, your page loads no third-party tags.',
        ],
      },
      {
        heading: 'Acceptable use',
        paragraphs: ['Your page and your ads may not be used for:'],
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
          'We may suspend or terminate an account that breaches acceptable use, preferably after a warning. In serious cases or under a court order, suspension is immediate. If we terminate on our own initiative through no fault of yours, we refund the proportional part of the plan already paid and the purchased, unspent traffic credit.',
        ],
      },
      {
        heading: 'Availability',
        paragraphs: [
          'We work to keep the service online, but we do not promise uninterrupted availability. Scheduled maintenance is announced in advance whenever possible. Outages caused by third parties, such as infrastructure and sign-in providers and the ad platforms, are outside our direct control.',
        ],
      },
      {
        heading: 'Content and ownership',
        paragraphs: [
          'What you publish stays yours. You grant us the license needed to host and display that content on your page and, when you buy paid traffic, to reproduce and adapt it in the creatives and ads served on your behalf. The trailers and copy generated for your campaign may be used freely by you. The software, the brand and the design of LoopGate and Sylux remain ours.',
        ],
      },
      {
        heading: 'Changes to these terms',
        paragraphs: [
          'Relevant changes, including price changes and changes to the media split, are announced at your registered email at least 30 days in advance. A new price or split only applies to periods and campaigns bought after the announcement.',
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
