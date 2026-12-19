import { AudioLinesIcon, ImageIcon } from "lucide-react";
import { useState } from "react";
import { InfoTip } from "@/components/info-tip";
import {
  SettingsRow,
  SettingsSectionGroup,
} from "@/components/settings-section";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n";
import {
  getAudioCompressionEnabled,
  getImageCompressionEnabled,
  setAudioCompressionEnabled,
  setImageCompressionEnabled,
} from "@/lib/upload-settings";

export function UploadsPanel() {
  const { t } = useI18n();
  const [imageCompression, setImageCompressionState] = useState(
    getImageCompressionEnabled(),
  );
  const [audioCompression, setAudioCompressionState] = useState(
    getAudioCompressionEnabled(),
  );

  return (
    <div className="tone-stack flex flex-col gap-5">
      <SettingsSectionGroup>
        <SettingsRow
          icon={ImageIcon}
          label={t("uploads.imageCompression")}
          labelSuffix={
            <InfoTip text={t("uploads.imageCompressionDescription")} />
          }
          action={
            <Switch
              aria-label={t("uploads.imageCompression")}
              checked={imageCompression}
              onCheckedChange={(checked) => {
                setImageCompressionState(checked);
                setImageCompressionEnabled(checked);
              }}
            />
          }
        />
        <SettingsRow
          icon={AudioLinesIcon}
          label={t("uploads.audioCompression")}
          labelSuffix={
            <InfoTip text={t("uploads.audioCompressionDescription")} />
          }
          action={
            <Switch
              aria-label={t("uploads.audioCompression")}
              checked={audioCompression}
              onCheckedChange={(checked) => {
                setAudioCompressionState(checked);
                setAudioCompressionEnabled(checked);
              }}
            />
          }
        />
      </SettingsSectionGroup>
    </div>
  );
}
