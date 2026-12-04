// MOCKUP ONLY, not for commit.
import { Icon } from '../components/Icon';
import type { IconName } from '../components/Icon';
import { Link } from '../app/router';
import { paths } from '../app/routes';
import './apps-mock.css';

export const mockOption: string =
  typeof window === 'undefined' ? '' : (new URLSearchParams(window.location.search).get('mock') ?? '');

export function HeroAppsNote() {
  return (
    <p className="apps-note">
      <Icon name="phone" size={16} />
      <span>
        Android and iPhone apps are coming soon. Until then, Arcafold works in your phone’s
        browser.
      </span>
    </p>
  );
}

const platforms: { icon: IconName; name: string; status: string; ready: boolean }[] = [
  { icon: 'monitor', name: 'Web', status: 'Available now', ready: true },
  { icon: 'phone', name: 'Android', status: 'Coming soon', ready: false },
  { icon: 'phone', name: 'iPhone', status: 'Coming soon', ready: false },
];

export function AppsSection() {
  return (
    <section id="apps" className="apps-strip" aria-labelledby="apps-title">
      <div className="apps-strip__card">
        <div className="apps-strip__copy">
          <span className="eyebrow">Apps</span>
          <h2 id="apps-title" className="section-title apps-strip__title">
            Android and iPhone apps are on the way.
          </h2>
          <p className="section-lede">
            Until they’re ready, Arcafold works in any browser on your phone or computer, with the
            same end-to-end encryption. Your library will be there when the apps arrive.
          </p>
        </div>
        <ul className="apps-strip__list">
          {platforms.map((p) => (
            <li key={p.name} className="apps-strip__row">
              <span className="apps-strip__icon">
                <Icon name={p.icon} size={20} />
              </span>
              <strong>{p.name}</strong>
              <span className={`apps-strip__pill${p.ready ? ' apps-strip__pill--ready' : ''}`}>
                {p.status}
              </span>
            </li>
          ))}
          <li className="apps-strip__foot">
            <Link to={paths.signup} className="story__more">
              Start on the web
              <Icon name="arrow-right" size={16} />
            </Link>
          </li>
        </ul>
      </div>
    </section>
  );
}

export function TopBar() {
  return (
    <div className="apps-bar" role="note">
      <Icon name="phone" size={15} />
      <span>
        <strong>Android and iPhone apps are coming soon.</strong>{' '}
        <span className="apps-bar__more">Arcafold works in any browser today.</span>
      </span>
    </div>
  );
}

/** D: a sticker on the hero phone, like the "Only you" one on the arch. */
export function PhoneSticker() {
  return (
    <span className="apps-sticker">
      <Icon name="phone" size={14} /> Android and iPhone apps coming soon
    </span>
  );
}

function MiniPhone({ photos, unlock }: { photos: string[]; unlock?: boolean }) {
  return (
    <div className="phone-frame apps-phone">
      <div className="phone-frame__screen">
        {unlock ? (
          <span className="apps-phone__unlock">
            <span className="mock-unlock__arch" />
            <span className="apps-phone__welcome">Welcome back</span>
            <span className="apps-phone__field">••••••••</span>
            <span className="apps-phone__button">Unlock</span>
          </span>
        ) : (
          <>
            <span className="phone-frame__top">Library</span>
            <span className="phone-frame__month">November</span>
            <span className="phone-frame__grid">
              {photos.map((src) => (
                <img key={src} src={src} alt="" />
              ))}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

/** E: a night section with the phone app, honestly marked as not out yet. */
export function PocketSection({ photos }: { photos: string[] }) {
  return (
    <section id="apps" className="night apps-pocket" aria-labelledby="apps-pocket-title">
      <div className="apps-pocket__inner">
        <div className="apps-pocket__copy">
          <span className="eyebrow">Coming soon</span>
          <h2 id="apps-pocket-title" className="section-title">
            Arcafold for Android and iPhone.
          </h2>
          <p className="section-lede">
            We’re building phone apps with backup while your library is locked, and the same
            encryption as the web. They’re not out yet.
          </p>
          <p className="section-lede">
            Until then, open arcafold.com in your phone’s browser. Everything you add now will be
            in the apps when they arrive.
          </p>
          <span className="apps-pocket__tags">
            <span>Android · Coming soon</span>
            <span>iPhone · Coming soon</span>
          </span>
        </div>
        <div className="apps-pocket__phones" aria-hidden="true">
          <MiniPhone photos={photos} unlock />
          <MiniPhone photos={photos} />
        </div>
      </div>
    </section>
  );
}

/** F: the closing arch says it, and the menu gets an "Apps · Soon" link. */
export function ClosingAppsLine() {
  return (
    <p className="apps-closing">
      <Icon name="phone" size={15} />
      Android and iPhone apps are coming soon. Get started in your browser today.
    </p>
  );
}
