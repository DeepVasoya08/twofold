/**
 * Pages that each answer one thing people search for (a hidden photo vault, leaving Google
 * Photos, keeping ID scans safe), prerendered like the landing page so search engines read
 * them without running the app. Every claim here must be true of the app today: no "free",
 * "unlimited" or "no limits", and nothing about prices beyond pointing at the landing page.
 */

export const FEATURE_SLUGS = [
  'hidden-photo-vault',
  'move-from-google-photos',
  'move-from-icloud',
  'store-id-documents',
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
        link: { label: 'How the encryption works', href: '/#how' },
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
