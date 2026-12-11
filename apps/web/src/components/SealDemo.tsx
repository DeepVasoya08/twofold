import { Icon } from './Icon';
import { landscapeDataUri, noiseDataUri, storedName } from '../mock/art';

import './seal-demo.css';

/** The one photo the animation follows. Same seed, same picture, so prerendering matches. */
const photo = landscapeDataUri({ seed: 113, palette: 'sunset', width: 240, height: 240 });
const noise = noiseDataUri(7);

/** What the server's list shows: a random name and a size, nothing about the photo. */
const stored = [
  { seed: 21, size: '2.4 MB' },
  { seed: 22, size: '3.1 MB' },
  { seed: 23, size: '1.8 MB' },
].map((file) => ({
  name: storedName(file.seed),
  size: file.size,
  noise: noiseDataUri(file.seed, 4),
}));

const steps = [
  {
    title: 'Locked on your phone',
    text: 'Encrypted before upload, with keys made from your password.',
  },
  { title: 'We only hold noise', text: 'Scrambled files under random names. We can’t open them.' },
  { title: 'Opened only by you', text: 'Your devices unlock photos in memory when you look.' },
];

function Photo({ variant }: { variant: 'phone' | 'laptop' }) {
  return (
    <span className="seal__photo">
      <img className="seal__noise" src={noise} alt="" />
      <img className={`seal__img seal__img--${variant}`} src={photo} alt="" />
      {variant === 'phone' && (
        <span className="seal__lock">
          <Icon name="lock" size={16} />
        </span>
      )}
    </span>
  );
}

/**
 * The hero's picture of end-to-end encryption: a photo is locked on the phone, travels as
 * scrambled data to a server that only lists random names, and opens again on another
 * device. Pure CSS animation, so it works prerendered; a still frame with reduced motion.
 */
export function SealDemo() {
  return (
    <figure className="seal">
      <div className="seal__stage" aria-hidden="true">
        <span className="seal__line" />

        <div className="seal__phone">
          <span className="seal__label">Your phone</span>
          <Photo variant="phone" />
        </div>

        <div className="seal__server">
          <span className="seal__label seal__label--dark">What we store</span>
          {stored.map((file) => (
            <span key={file.name} className="seal__row">
              <img src={file.noise} alt="" />
              <span className="seal__name">
                {file.name}
                <small>{file.size}</small>
              </span>
            </span>
          ))}
        </div>

        <div className="seal__laptop">
          <span className="seal__label">Other devices</span>
          <Photo variant="laptop" />
        </div>

        <span className="seal__packet">
          <img src={noise} alt="" />
        </span>
      </div>

      <figcaption>
        <ol className="seal__steps">
          {steps.map((step) => (
            <li key={step.title} className="seal__step">
              <strong>{step.title}</strong>
              <span>{step.text}</span>
            </li>
          ))}
        </ol>
      </figcaption>
    </figure>
  );
}
