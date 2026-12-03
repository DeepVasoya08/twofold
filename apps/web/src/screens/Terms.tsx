import { Link } from '../app/router';
import { paths } from '../app/routes';
import { Fill, LegalPage } from '../components/LegalPage';
import { serviceFacts } from '../legal/details';

export function Terms() {
  return (
    <LegalPage
      title="Terms of Use"
      uses={['operator', 'contactEmail', 'jurisdiction']}
      summary={
        <>
          <strong>The short version.</strong>
          <ul>
            <li>Your photos stay yours. We only store them, encrypted.</li>
            <li>
              Only you hold your keys. If you lose your password and your recovery key, we can’t get
              your photos back.
            </li>
            <li>Don’t use Arcafold for anything illegal or to harm other people.</li>
            <li>Keep your own copies of anything you can’t afford to lose.</li>
          </ul>
        </>
      }
    >
      <h2>Agreeing to these terms</h2>
      <p>
        These terms are an agreement between you and{' '}
        <Fill field="operator" label="legal name of the operator" /> (“we”, “us”), which runs
        Arcafold. By creating an account or using Arcafold, you agree to them and to our{' '}
        <Link to={paths.privacy}>Privacy Policy</Link>. If you don’t agree, please don’t use
        Arcafold.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>
          Arcafold has no minimum age. If you are under the age at which you can agree to these
          terms where you live, a parent or guardian must agree to them for you.
        </li>
        <li>Give a real email address you control, and keep your passwords to yourself.</li>
        <li>You’re responsible for what happens in your account.</li>
      </ul>

      <h2>Your keys and your recovery key</h2>
      <p>
        Arcafold is end-to-end encrypted: your passwords and keys never reach us, so we can’t reset
        a password or open your photos for you.
      </p>
      <ul>
        <li>
          When you sign up you get a <strong>recovery key</strong>. It is the only way back into
          your library if you forget your password. Keep it somewhere safe.
        </li>
        <li>
          A <strong>private space</strong> has no recovery key. If you forget its password, its
          contents are lost for good.
        </li>
        <li>
          If you lose access this way, we can’t help you recover your photos, and we aren’t
          responsible for that loss.
        </li>
      </ul>

      <h2>Storage</h2>
      <p>
        Each account can store up to {serviceFacts.storageLimit} of encrypted data, shared across
        its library and private space. We may change limits in the future, and will tell you before
        a change affects photos you’ve already stored.
      </p>
      <p>
        A paid plan raises that limit for as long as it’s paid for. If a plan ends while your
        account stores more than the Free plan allows, nothing new can be uploaded, and everything
        already stored stays, so you can view, download and delete it. If the account is still over
        the Free limit three months after the plan ends, your newest uploads are deleted until it’s
        under. We email you when the plan ends, and again two months, one month and a week before
        anything is deleted. Choosing a plan again, or deleting enough to get under the limit, stops
        this.
      </p>

      <h2 id="plans">Plans and payments</h2>
      <ul>
        <li>
          Paid plans are sold on the Arcafold website, in Indian rupees. Arcafold is not registered
          under GST, so no GST is charged: the price shown is the full price. Payments are made
          through Razorpay.
        </li>
        <li>
          A plan renews automatically at the end of each month or year, at the price it started on,
          until you cancel it. You can cancel any time from Plans in Settings: it stops renewing,
          and you keep the plan until the end of the time you’ve paid for.
        </li>
        <li>
          Moving to a bigger plan starts it at once. You pay the difference for the rest of the
          current period (the new plan’s price for the days left, less the unused part of the old
          one), and it then renews at its own price. Moving to a smaller plan, or to another billing
          period, starts when the time you’ve paid for ends.
        </li>
        <li>
          If a renewal can’t be charged, your plan keeps working for 7 more days while the payment
          is tried again. If it still fails, the plan ends.
        </li>
        <li id="refunds">
          <strong>Refunds.</strong> We don’t refund the unused part of a period when you cancel or
          move to a smaller plan. If you were charged by mistake, for example twice for the same
          period or after you cancelled, write to us within 30 days and we’ll refund the wrong
          charge in full, to the way you paid, usually within 5 to 7 working days. When setting up
          automatic payments, Razorpay may take a small amount to check them; it gives that back by
          itself.
        </li>
        <li>
          If we change a plan’s price, we’ll tell you first, and the new price applies only to plans
          bought or changed after that.
        </li>
        <li>
          If something about a payment looks wrong, please write to us before raising a dispute with
          your bank, so we can put it right quickly.
        </li>
      </ul>

      <h2>Your content</h2>
      <p>
        You keep all rights to the photos and other content you put in Arcafold. You give us only
        the permission we need to store your encrypted content, make copies of it to keep it safe,
        and deliver it to you and the people you share it with. Because it’s encrypted, we can’t see
        it, and we don’t use it for anything else.
      </p>
      <p>
        You’re responsible for having the right to store and share what you upload, including photos
        of other people.
      </p>

      <h2>Sharing</h2>
      <p>
        When you share a library or album, the people you invite can view and download those photos,
        and, if you allow it, add, edit and delete them. They can keep copies even after you stop
        sharing. You’re responsible for who you invite.
      </p>

      <h2>Acceptable use</h2>
      <p>You agree not to use Arcafold to:</p>
      <ul>
        <li>store or share anything illegal, including child sexual abuse material;</li>
        <li>
          share intimate images of anyone without their consent, or harass, threaten or exploit
          anyone;
        </li>
        <li>infringe anyone else’s copyright, privacy or other rights;</li>
        <li>
          interfere with the service, try to break its security, or access accounts or data that
          aren’t yours;
        </li>
        <li>use automated means to create accounts or overload the service.</li>
      </ul>
      <p>
        We can’t see your content, but we will act on credible reports and on valid legal requests,
        which can include suspending or closing accounts. Report abuse to{' '}
        <Fill field="contactEmail" label="contact email" />.
      </p>

      <h2>The service</h2>
      <p>
        We work hard to keep Arcafold available and your data safe, but Arcafold is provided “as is”
        and “as available”. Features may change, and the service may sometimes be interrupted. Keep
        your own copies of photos you can’t afford to lose; you can download your originals at any
        time.
      </p>

      <h2>Ending your use</h2>
      <p>
        You can stop using Arcafold and delete your account in Settings at any time. We may suspend
        or close an account that breaks these terms or puts the service or others at risk. If we
        ever shut Arcafold down, we’ll give reasonable notice so you can download your photos first.
      </p>

      <h2>Liability</h2>
      <p>
        To the extent the law allows, we aren’t liable for indirect or consequential losses, or for
        loss of data caused by lost passwords or recovery keys. Nothing in these terms limits rights
        you have under consumer law that can’t be limited by agreement.
      </p>

      <h2>Governing law</h2>
      <p>
        These terms are governed by the laws of <Fill field="jurisdiction" label="jurisdiction" />,
        and disputes will be handled by its courts, unless the law where you live gives you the
        right to bring a claim there.
      </p>

      <h2>Changes to these terms</h2>
      <p>
        If we change these terms, we’ll update the date at the top, and tell you in the app or by
        email before significant changes take effect. Continuing to use Arcafold after that means
        you accept the new terms.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these terms: <Fill field="contactEmail" label="contact email" />.
      </p>
    </LegalPage>
  );
}
