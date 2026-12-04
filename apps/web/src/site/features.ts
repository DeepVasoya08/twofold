/**
 * Pages that each answer one thing people search for (a hidden photo vault, leaving Google
 * Photos, keeping ID scans safe), prerendered like the landing page so search engines read
 * them without running the app. Every claim here must be true of the app today: no "free",
 * "unlimited" or "no limits", and nothing about prices beyond pointing at the landing page.
 */

import { legalDetails } from '../legal/details';

/** Where security problems are reported: the address `security.txt` gives. */
const SECURITY_CONTACT = legalDetails.contactEmail ?? 'support@arcafold.com';

export const FEATURE_SLUGS = [
  'hidden-photo-vault',
  'move-from-google-photos',
  'move-from-icloud',
  'store-id-documents',
  'share-photos-privately',
  'arcafold-vs-google-photos',
  'arcafold-vs-ente',
  'arcafold-vs-proton-drive',
  'security',
] as const;

export type FeatureSlug = (typeof FEATURE_SLUGS)[number];

/** A link at the end of a section: an app path, or a section of the landing page. */
export interface FeatureLink {
  label: string;
  href: string;
}

export interface FeatureSection {
  heading: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
  link?: FeatureLink;
}

/** One line of a comparison table: what Arcafold does, and what the other service does. */
export interface ComparisonRow {
  label: string;
  arcafold: string;
  other: string;
}

/**
 * A side-by-side with another service. Its facts come from that service's own pages or
 * independent ones, listed in `sources` and checked on `checkedOn`; recheck them before
 * changing the page, since other services change their plans.
 */
export interface Comparison {
  other: string;
  /** "4 December 2026": when the other service's facts were last checked. */
  checkedOn: string;
  rows: readonly ComparisonRow[];
  sources: readonly FeatureLink[];
}

export interface FeaturePage {
  slug: FeatureSlug;
  /** Served at `/<slug>`. */
  path: string;
  /** The tab and search result title, ending in " · Arcafold" (60 characters at most). */
  title: string;
  /** The search result snippet (160 characters at most). */
  description: string;
  /** Its short name in the site footer. */
  navLabel: string;
  eyebrow: string;
  heading: string;
  lede: string;
  sections: readonly FeatureSection[];
  /** The limits and trade-offs someone should know before relying on it. */
  goodToKnow: readonly string[];
  /** Other feature pages worth reading next. */
  related: readonly FeatureSlug[];
  comparison?: Comparison;
}

const pages: readonly Omit<FeaturePage, 'path'>[] = [
  {
    slug: 'hidden-photo-vault',
    title: 'Hidden photo vault with a second password · Arcafold',
    description:
      'Hide photos behind a second password, end-to-end encrypted and backed up. Your library looks the same whether or not a private space exists.',
    navLabel: 'Hidden photo vault',
    eyebrow: 'Private space',
    heading: 'A hidden photo vault that’s backed up',
    lede: 'Most photo vault apps keep hidden photos on one phone. Arcafold keeps them in a separate private space, encrypted on your device and backed up, and opened by a second password typed into the same unlock box.',
    sections: [
      {
        heading: 'One box, two passwords',
        paragraphs: [
          'Your everyday password opens your library. Set up a second password in Settings, type it into the same box, and your private space opens instead. The unlock screen is the same either way, so nothing on it shows which one you opened.',
        ],
      },
      {
        heading: 'Nothing in your library points to it',
        paragraphs: [
          'Your library looks the same with or without a private space. Settings always offers to set one up, and moving a photo with a wrong password gets the same answer as having no private space at all.',
          'Every account starts with a random placeholder the same size as a real private space’s key, so the account we store looks the same whether you’ve set one up or not.',
        ],
      },
      {
        heading: 'Its own photos, albums and sharing',
        paragraphs: [
          'The private space has its own photos and albums, under its own keys, so opening one space never opens the other.',
        ],
        bullets: [
          'Move a photo in from your library whenever you like. The first move after unlocking asks for the second password, then it stays open until Arcafold locks.',
          'Sharing your library never shares your private space. You can share it separately, or not at all.',
          'Search, faces and documents work there too, worked out on your device.',
        ],
      },
      {
        heading: 'Backed up, not stuck on one phone',
        paragraphs: [
          'Photos are encrypted on your device before they’re uploaded, so we store files we can’t open. Lose your phone and your private space is still there: sign in somewhere else and type the second password.',
        ],
        link: { label: 'How the encryption works', href: '/security' },
      },
    ],
    goodToKnow: [
      'The private space has no recovery key. If you forget its password, nobody can open those photos again, including us.',
      'Use a password you don’t use anywhere else, and choose Never when a browser or password manager offers to save it.',
      'Arcafold doesn’t disguise itself as another app or hide its icon. What’s hidden is the private space inside it.',
      'Someone who can compare old and new copies of our stored data could tell that a private space was set up or its password changed, but nothing about what’s in it.',
    ],
    related: ['store-id-documents', 'move-from-google-photos'],
  },
  {
    slug: 'move-from-google-photos',
    title: 'Move from Google Photos to an encrypted library · Arcafold',
    description:
      'Move your Google Photos to Arcafold. Pick photos directly, or import a Takeout export with its albums and favorites, encrypted on your device.',
    navLabel: 'Move from Google Photos',
    eyebrow: 'Import',
    heading: 'Move from Google Photos',
    lede: 'There are two ways to bring your photos over. Both encrypt every photo on your device before it’s uploaded, so the copy in Arcafold is one only you can open.',
    sections: [
      {
        heading: 'Quickest: Connect Google Photos',
        paragraphs: [
          'In Arcafold, open Settings, then Import, and choose Connect Google Photos. Sign in with Google, pick up to 2,000 photos in Google Photos, and come back. Each photo downloads straight into your browser and is encrypted there.',
          'Albums don’t come over this way. For those, use a Takeout export.',
        ],
      },
      {
        heading: 'Everything, with albums: a Takeout export',
        paragraphs: [
          'Ask Google Takeout for Google Photos only, as .zip files. When they’re ready, open Settings, then Import in Arcafold, and choose all the zip files.',
        ],
        bullets: [
          'Albums, favorites and the date each photo was taken come with them.',
          'Where Google kept an edited copy, the edited copy comes in.',
          'Photos in Google’s Trash and Locked Folder are left out.',
          'The export is read on your device, one photo at a time. It isn’t uploaded as a zip.',
        ],
      },
      {
        heading: 'Choose what fits',
        paragraphs: [
          'Before anything starts, the import lists each year with how many photos it has and about how much space it will take, and ticks the newest years that fit in your storage. Untick or tick years to suit you.',
        ],
        link: { label: 'See storage plans', href: '/#pricing' },
      },
      {
        heading: 'Safe to run again',
        paragraphs: [
          'Photos you already have are skipped, so you can stop an import and carry on later, or import the same export twice without getting doubles. You can keep using Arcafold while it runs.',
        ],
      },
    ],
    goodToKnow: [
      'Arcafold can’t store videos yet. They’re counted and skipped.',
      'Arcafold doesn’t delete anything from Google. Keep your Google Photos copy until you’ve checked everything arrived.',
      'The import runs in your browser tab, so leave it open until it finishes. Locking Arcafold stops it.',
    ],
    related: ['move-from-icloud', 'hidden-photo-vault'],
  },
  {
    slug: 'move-from-icloud',
    title: 'Move from iCloud and Apple Photos, encrypted · Arcafold',
    description:
      'Bring iCloud Photos into Arcafold: upload from your iPhone’s photo library, or import Apple’s export with albums and favorites, encrypted on your device.',
    navLabel: 'Move from iCloud Photos',
    eyebrow: 'Import',
    heading: 'Move from iCloud and Apple Photos',
    lede: 'Apple doesn’t let other apps reach iCloud Photos directly, so there are three ways in. Each one encrypts every photo on your device before it’s uploaded.',
    sections: [
      {
        heading: 'Quickest: from your iPhone or iPad',
        paragraphs: [
          'Open Arcafold in your browser, tap Upload photos, and your device’s picker offers your Photo Library. Choose as many as you like and keep browsing while they upload.',
        ],
      },
      {
        heading: 'Everything, with albums: Apple’s copy of iCloud Photos',
        paragraphs: [
          'Ask privacy.apple.com for a copy of your iCloud Photos. Apple sends it in parts, as zip files. In Arcafold, open Settings, then Import, and choose all of them.',
        ],
        bullets: [
          'Albums, favorites and the date each photo was taken come with them.',
          'Photos you deleted are never imported.',
          'Photos you hid in Apple Photos only go into your private space, never your library.',
        ],
        link: { label: 'About the private space', href: '/hidden-photo-vault' },
      },
      {
        heading: 'From a Mac',
        paragraphs: [
          'In Photos, select what you want, then choose File, Export, Export Unmodified Originals, into a folder. In Arcafold, open Settings, then Import, and choose that folder. Each photo is dated from its own details.',
        ],
      },
      {
        heading: 'Safe to run again',
        paragraphs: [
          'Photos you already have are skipped, so you can stop an import and carry on later without getting doubles. Before it starts, the import shows how much space each year takes and ticks the years that fit.',
        ],
        link: { label: 'See storage plans', href: '/#pricing' },
      },
    ],
    goodToKnow: [
      'Arcafold can’t store videos yet. They’re counted and skipped, and a Live Photo comes in as its still photo.',
      'Arcafold doesn’t delete anything from iCloud. Keep your iCloud copy until you’ve checked everything arrived.',
      'A Mac export has no albums, so its folders don’t become albums.',
    ],
    related: ['move-from-google-photos', 'hidden-photo-vault'],
  },
  {
    slug: 'store-id-documents',
    title: 'Store ID documents and receipts encrypted · Arcafold',
    description:
      'Keep scans of your Aadhaar, PAN, passport, receipts and bills end-to-end encrypted next to your photos, sorted on your device and easy to find.',
    navLabel: 'ID documents and receipts',
    eyebrow: 'Files',
    heading: 'Keep ID documents encrypted, and easy to find',
    lede: 'Scans of your Aadhaar, PAN card, passport and bills tend to end up in a chat, an email, or a pile of loose photos. Arcafold keeps them encrypted in Files, next to your photos.',
    sections: [
      {
        heading: 'Encrypted before it’s uploaded',
        paragraphs: [
          'PDFs, Word documents and photos of documents are encrypted on your device, name included, before they’re uploaded. Our servers can’t tell a document from a photo, let alone read it.',
        ],
      },
      {
        heading: 'Sorted for you, on your device',
        paragraphs: [
          'Files sorts what you add into IDs and travel, Receipts and invoices, Bank and finance, Tax, Medical, Work and contracts, School and Notes. The sorting happens on your phone or computer, never on our servers.',
          'With Smart search on, photos that look like documents, such as receipts, ID cards and scanned forms, show up in Files too.',
        ],
      },
      {
        heading: 'Find them by typing',
        paragraphs: [
          'Type “passport” or “bills” in the search box. Files match by name, type, category and a few words kept from inside them, and PDFs, text and Word documents open right in Arcafold.',
        ],
      },
      {
        heading: 'Folders, and sharing one file',
        paragraphs: [
          'Make folders as deep as you like. Share one file, or one folder, with someone you choose, as view only or able to edit, and stop sharing any time.',
        ],
      },
      {
        heading: 'Your most private ones, behind a second password',
        paragraphs: [
          'Keep the documents you’d rather nobody saw in your private space, which has its own Files and opens with a second password.',
        ],
        link: { label: 'About the private space', href: '/hidden-photo-vault' },
      },
    ],
    goodToKnow: [
      'A scan in Arcafold is your own copy. It isn’t an official or verified document, and it doesn’t replace DigiLocker.',
      'If you lose both your password and your recovery key, nobody can open your files, including us.',
      'Files count towards the same storage as your photos.',
    ],
    related: ['hidden-photo-vault', 'move-from-google-photos'],
  },
  {
    slug: 'share-photos-privately',
    title: 'Share photos privately, end-to-end encrypted · Arcafold',
    description:
      'Share your whole library or one album with people you choose. View only or add and edit, and a four-word check before anything is shared.',
    navLabel: 'Share photos privately',
    eyebrow: 'Sharing',
    heading: 'Share photos with only the people you choose',
    lede: 'Sending photos in a chat squeezes them and leaves copies everywhere. Arcafold shares them from your library, still end-to-end encrypted, with people you invite yourself.',
    sections: [
      {
        heading: 'Your whole library, or just one album',
        paragraphs: [
          'Invite someone to everything, or to one album, folder or file. Photos added to a shared album later show up for them too.',
        ],
      },
      {
        heading: 'View only, or add and edit',
        paragraphs: [
          'Choose what they can do when you invite them. View only lets them look and download. Add and edit also lets them add photos, favorite and organize. You can change it, or stop sharing, at any time.',
        ],
      },
      {
        heading: 'A four-word check before anything is shared',
        paragraphs: [
          'Send an invite link, or a code to type in. When they accept, you both see the same four words. Check them together, by call or in person, and only then press They match, share. Nothing is shared before that.',
        ],
        bullets: [
          'The words prove the person who accepted is the person you invited, not someone who got hold of the link.',
          'An invite can be accepted for 7 days, and you can cancel it any time before.',
        ],
      },
      {
        heading: 'Still encrypted when shared',
        paragraphs: [
          'Shared photos stay end-to-end encrypted. The people you share with get access to them, and we still can’t open them.',
        ],
        link: { label: 'How the encryption works', href: '/security' },
      },
      {
        heading: 'Your private space stays separate',
        paragraphs: [
          'Sharing your library never shares your private space. If you want to share something from it, you share it from inside the private space, on its own.',
        ],
        link: { label: 'About the private space', href: '/hidden-photo-vault' },
      },
    ],
    goodToKnow: [
      'The people you share with need an Arcafold account. There are no public links that anyone can open.',
      'Anyone you share with can download what they can see, so share only with people you trust.',
      'Videos can’t be stored or shared yet.',
    ],
    related: ['hidden-photo-vault', 'arcafold-vs-google-photos'],
  },
  {
    slug: 'arcafold-vs-google-photos',
    title: 'Arcafold vs Google Photos: an honest comparison · Arcafold',
    description:
      'How Arcafold and Google Photos differ on encryption, who can see your photos, storage, videos and price, and when Google Photos is the better pick.',
    navLabel: 'Arcafold vs Google Photos',
    eyebrow: 'Compare',
    heading: 'Arcafold vs Google Photos',
    lede: 'Google Photos is excellent at what it does, and it does it by reading your photos. Arcafold does less, and can’t read them. Here’s how they differ.',
    sections: [
      {
        heading: 'Who can see your photos',
        paragraphs: [
          'Google Photos keeps your library readable on Google’s servers, which is how it groups faces and searches for you there. Arcafold encrypts every photo on your device before upload, and does its search and face grouping on your device too, so our servers only ever hold files they can’t open.',
        ],
      },
      {
        heading: 'Moving over is easy',
        paragraphs: [
          'Pick photos straight from Google Photos, or import a Takeout export with its albums and favorites. Nothing is deleted at Google.',
        ],
        link: { label: 'Move from Google Photos', href: '/move-from-google-photos' },
      },
    ],
    goodToKnow: [
      'Arcafold has no password reset. Keep your recovery key safe, or a lost password means a lost library.',
      'Arcafold can’t store videos yet, so you may want to keep videos where they are for now.',
    ],
    related: ['move-from-google-photos', 'arcafold-vs-ente'],
    comparison: {
      other: 'Google Photos',
      checkedOn: '4 December 2026',
      rows: [
        {
          label: 'End-to-end encrypted',
          arcafold: 'Yes, every photo, preview, album and date',
          other: 'No. Google can read what’s stored',
        },
        {
          label: 'Face grouping and search',
          arcafold: 'Worked out on your device',
          other: 'Worked out by Google from your photos',
        },
        {
          label: 'Hidden photos',
          arcafold: 'A separate private space with its own password',
          other: 'Locked Folder',
        },
        { label: 'Videos', arcafold: 'Upcoming', other: 'Yes' },
        {
          label: 'Storage before paying',
          arcafold: '1 GB',
          other: '15 GB, shared with Gmail and Drive',
        },
        {
          label: 'Paying',
          arcafold: 'In rupees, by UPI AutoPay, card or netbanking',
          other: 'Google One, in rupees',
        },
        {
          label: 'Documents next to photos',
          arcafold: 'Yes, in Files, sorted on your device',
          other: 'In Google Drive, a separate app',
        },
      ],
      sources: [
        {
          label: 'privacytools.io on Google Photos',
          href: 'https://privacytools.io/alternatives/to/google-photos',
        },
        { label: 'Tuta on Google Photos', href: 'https://tuta.com/blog/google-photos-alternative' },
        {
          label: 'Google: how your storage works',
          href: 'https://support.google.com/accounts/answer/9312312',
        },
      ],
    },
  },
  {
    slug: 'arcafold-vs-ente',
    title: 'Arcafold vs Ente Photos: an honest comparison · Arcafold',
    description:
      'Arcafold and Ente both encrypt photos on your device. How they differ on hidden spaces, documents, videos, storage and price, and when Ente fits better.',
    navLabel: 'Arcafold vs Ente',
    eyebrow: 'Compare',
    heading: 'Arcafold vs Ente Photos',
    lede: 'Ente and Arcafold are built the same way at heart: photos are encrypted on your device, and search and faces are worked out there too. The differences are in what each one adds on top.',
    sections: [
      {
        heading: 'What Arcafold adds',
        paragraphs: [
          'A second password that opens a separate private space from the same unlock box, with nothing in your library pointing to it. Documents live in Files next to your photos, sorted on your device. Invites are confirmed with a four-word check before anything is shared.',
        ],
        link: { label: 'About the private space', href: '/hidden-photo-vault' },
      },
    ],
    goodToKnow: [
      'Neither service can reset your password. Keep your recovery key safe with either.',
      'Ente’s details here come from Ente’s own pages, checked on the date below. Check them yourself before you choose.',
    ],
    related: ['hidden-photo-vault', 'arcafold-vs-proton-drive'],
    comparison: {
      other: 'Ente',
      checkedOn: '4 December 2026',
      rows: [
        { label: 'End-to-end encrypted', arcafold: 'Yes', other: 'Yes' },
        { label: 'Search and faces on your device', arcafold: 'Yes', other: 'Yes' },
        {
          label: 'Documents next to photos',
          arcafold: 'Yes, in Files',
          other: 'In Ente Locker, a separate app',
        },
        { label: 'Videos', arcafold: 'Upcoming', other: 'Yes' },
        { label: 'Storage before paying', arcafold: '1 GB', other: '10 GB' },
        { label: 'Family plan', arcafold: 'No', other: 'Yes, up to 6 people' },
        { label: 'Public share links', arcafold: 'No, invites only', other: 'Yes' },
      ],
      sources: [
        {
          label: 'Ente vs Proton Drive (Ente)',
          href: 'https://ente.com/compare/ente-vs-proton-drive-photos/',
        },
        {
          label: 'Best Google Photos alternatives (Ente)',
          href: 'https://ente.com/compare/best-google-photos-alternatives-in-2026/',
        },
      ],
    },
  },
  {
    slug: 'arcafold-vs-proton-drive',
    title: 'Arcafold vs Proton Drive for photos · Arcafold',
    description:
      'Arcafold and Proton Drive both keep photos end-to-end encrypted. How they differ on photo features, videos and storage, honestly.',
    navLabel: 'Arcafold vs Proton Drive',
    eyebrow: 'Compare',
    heading: 'Arcafold vs Proton Drive for photos',
    lede: 'Proton Drive is encrypted cloud storage that also backs up photos, as part of Proton’s mail, VPN and password apps. Arcafold is a photo library first. Both encrypt on your device.',
    sections: [
      {
        heading: 'A photo library first',
        paragraphs: [
          'Arcafold is built around photos: a timeline, albums, favorites, search by what’s in a photo, and people grouped by face, all worked out on your device. Documents sit next to them in Files.',
        ],
        link: { label: 'Move from Google Photos', href: '/move-from-google-photos' },
      },
    ],
    goodToKnow: [
      'Proton’s details here come from Proton’s own page, checked on the date below. Check them yourself before you choose.',
    ],
    related: ['arcafold-vs-ente', 'hidden-photo-vault'],
    comparison: {
      other: 'Proton Drive',
      checkedOn: '4 December 2026',
      rows: [
        { label: 'End-to-end encrypted', arcafold: 'Yes', other: 'Yes' },
        {
          label: 'Search by what’s in a photo, and faces',
          arcafold: 'Yes, on your device',
          other: 'Filters and a timeline',
        },
        { label: 'Videos', arcafold: 'Upcoming', other: 'Yes' },
        { label: 'Storage before paying', arcafold: '1 GB', other: '5 GB' },
        {
          label: 'Comes with',
          arcafold: 'Photos and documents',
          other: 'Part of Proton, alongside Mail, VPN and Pass',
        },
      ],
      sources: [
        {
          label: 'Proton Drive for photos (Proton)',
          href: 'https://proton.me/drive/google-photos-alternative',
        },
      ],
    },
  },
  {
    slug: 'security',
    title: 'Security: how Arcafold encrypts your photos · Arcafold',
    description:
      'How Arcafold keeps photos private: encrypted on your device, keys we never see, what our servers can still see, and the trade-offs we chose.',
    navLabel: 'Security',
    eyebrow: 'Security',
    heading: 'How Arcafold keeps your photos private',
    lede: 'Your photos are encrypted on your phone or computer before they’re uploaded, with keys made from your password on your device. Here’s how that works, what our servers can still see, and the trade-offs we chose.',
    sections: [
      {
        heading: 'Encrypted on your device',
        paragraphs: [
          'Every photo gets its own random key. The photo and a small preview are each encrypted with XChaCha20-Poly1305 from libsodium, a widely used and well-reviewed encryption library, before anything is uploaded. A stored file that has been changed in any way fails to open, so it can’t be quietly altered.',
          'Each photo’s key, date, favorite and albums, and every album name, are sealed the same way and padded, so even their sizes say little.',
        ],
      },
      {
        heading: 'Your password stays on your device',
        paragraphs: [
          'Your password is turned into a key on your device with Argon2id, a hash built to make every guess slow and costly. The app refuses weaker settings, even if a server asked for them.',
          'We keep only a check value that lets you sign in. Guessing your password from it still costs a full Argon2id run for every guess.',
        ],
        bullets: [
          'Your recovery key is 12 words, made on your device. It opens your library if you forget your password.',
          'There’s no password reset, because we hold nothing that could open your photos.',
        ],
      },
      {
        heading: 'What our servers can see',
        paragraphs: [
          'To run your account we see your email address, your name, how much storage you use, and what kind of devices you’re signed in on (like “Chrome on Android”). Not your photos, their dates or places, your album names or what you search for.',
        ],
        bullets: [
          'Stored files get random names, never your file names.',
          'Photos are stored under a random id that your device holds, not filed under your account.',
          'Our server keeps no log of each request.',
        ],
      },
      {
        heading: 'Search and faces stay on your device',
        paragraphs: [
          'Smart search, face grouping and document sorting run on your own phone or computer. What they work out is encrypted like your photos before it’s saved, and what you type into search is never sent anywhere.',
          'Face grouping only starts after you say yes to it.',
        ],
      },
      {
        heading: 'Sharing the server enforces',
        paragraphs: [
          'When you share, the other person gets a key to that library or album only, never your password or your private space. Before anything is shared, you both check the same four words, so nobody can slip in between.',
          'Whether someone can only view, or add and edit too, is checked by our server on every request, so a change or a stop takes effect right away.',
        ],
        link: { label: 'How private sharing works', href: '/share-photos-privately' },
      },
      {
        heading: 'Signing in',
        paragraphs: [
          'Arcafold is served over HTTPS only, with a strict content security policy that lets only its own code run.',
        ],
        bullets: [
          'Your session is a cookie that page scripts can’t read and other sites can’t send.',
          'Failed sign-ins are limited for each address and each account.',
          'Each new sign-in is emailed to you.',
          'Changing your password or recovery key signs out your other devices.',
          'On Android, the app blocks screenshots and keeps decrypted photos in memory only.',
        ],
      },
      {
        heading: 'Found a problem?',
        paragraphs: [
          `If you think you’ve found a security problem, please write to ${SECURITY_CONTACT}. Our security.txt file gives the same address.`,
        ],
        link: { label: 'Email us', href: `mailto:${SECURITY_CONTACT}` },
      },
    ],
    goodToKnow: [
      'The web app runs the code our server sends each time you open it, so you rely on that code being honest. That’s true of every app that encrypts in a browser.',
      'The private space has no recovery key. Forget its password and nobody can open those photos again, including us.',
      'When you stop sharing, our server refuses that person from then on, but your keys don’t change yet. If they later got hold of a copy of our stored data, they could still read it with the keys they had.',
      'Which spaces belong to which account is kept sealed, under a key only our server code holds, so it can erase an account once it’s deleted, or remove the newest uploads of one that stays over its storage for three months after its plan ends. Whoever runs that code could read those links, but never your photos.',
      'Photos you download are saved unencrypted on that device. The app tells you before it saves them.',
      'Before launch we tested Arcafold by trying to break into it, and fixed what we found. There hasn’t been an independent audit yet.',
    ],
    related: ['hidden-photo-vault', 'share-photos-privately'],
  },
];

export const featurePages: readonly FeaturePage[] = pages.map((page) => ({
  ...page,
  path: `/${page.slug}`,
}));

export function featurePage(slug: FeatureSlug): FeaturePage {
  const page = featurePages.find((candidate) => candidate.slug === slug);
  if (!page) throw new Error(`No feature page for ${slug}`);
  return page;
}
