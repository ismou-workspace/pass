import { SettingGroup, SettingRow } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';

/** What the phone app does: the web can't change a phone, so no switch. */
export function PhonePage() {
  const m = useMessages().phone;
  return (
    <>
      <SettingGroup>
        <SettingRow key="autofill" title={m.autofill} />
        <SettingRow key="fingerprint" title={m.fingerprint} detail={m.fingerprintText} />
        <SettingRow key="passkeys" title={m.passkeys} detail={m.passkeysText} />
      </SettingGroup>
      <p className="px-7 text-small">{m.where}</p>
    </>
  );
}
