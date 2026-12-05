import type { VideoOverview } from '../../server/video-overview';
import type { YoutubeChecks } from './videoChecks';

export type VideoStepEntry = [label: string, on: boolean, hint: string];

/**
 * Builds the 5 progress steps for a video or short:
 * CapCut -> Exported -> Uploaded -> Packaging (metadata + thumbnail) -> Pkg Uploaded.
 */
export function videoStepEntries(item: VideoOverview, checks?: YoutubeChecks): VideoStepEntry[] {
  const metadataDone = !item.metadataMissing.length;
  const packagingDone = metadataDone && item.localThumbnail;
  const packagingMissing = [
    ...(item.metadataMissing.length ? [`Metadata (${item.metadataMissing.join(', ')})`] : []),
    ...(!item.localThumbnail ? ['Thumbnail (no Thumbnail\\Thumbnail.png or .jpg)'] : []),
  ];
  const uploaded = item.link === 'linked';
  const packagingUploaded = uploaded && packagingDone && !!checks && checks.issues.length === 0;
  const pkgUploadedHint = !uploaded
    ? 'Upload the video to YouTube first.'
    : !packagingDone
      ? 'Finish Packaging (metadata and thumbnail) first.'
      : !checks
        ? 'YouTube packaging has not been checked yet. Open View and Compare Packaging or run Check Linked Videos on YouTube.'
        : checks.issues.length
          ? `YouTube still needs: ${checks.issues.join(', ')}.`
          : 'YouTube has the metadata and custom thumbnail.';

  return [
    ['CapCut', item.capcut, item.capcut ? 'A CapCut project with this name exists.' : 'No CapCut project with this name.'],
    ['Exported', item.exported, item.exported ? 'A video file is in Exports.' : 'Nothing in Exports yet.'],
    ['Uploaded', uploaded, uploaded ? 'A YouTube link is saved in HeartQuarters.' : item.link === 'unknown' ? 'Whether it is on YouTube could not be determined.' : 'No YouTube link is saved here. This does not mean the video is absent from YouTube.'],
    ['Packaging', packagingDone, packagingDone ? 'The newest packaging version has all metadata fields and a thumbnail.' : `Still needed in the newest packaging version: ${packagingMissing.join('; ')}.`],
    ['Pkg Uploaded', packagingUploaded, pkgUploadedHint],
  ];
}

/**
 * How far a video is on its way to YouTube: CapCut, Exported, Uploaded, Packaging, Pkg Uploaded. Each step is filled when
 * it's done; when every step is done the bar turns a stronger green. Hover a step to see what it checks.
 */
export function VideoSteps({ item, checks }: { item: VideoOverview; checks?: YoutubeChecks }) {
  const steps = videoStepEntries(item, checks);
  const done = steps.every(([, on]) => on);
  return (
    <span className={`video-steps${done ? ' all-done' : ''}`}>
      {steps.map(([label, on, hint]) => (
        <span key={label} className={`video-step${on ? ' on' : ''}`} title={hint}>
          {label}
        </span>
      ))}
    </span>
  );
}
