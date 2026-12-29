// Play lists every permission the build declares, and the Data safety form has
// to account for them. The app only ever opens the photo library
// (usePhotoUpload), so the camera, microphone and draw-over-other-apps
// permissions that expo-image-picker and Expo's template add are blocked.
import { readFileSync } from 'fs';
import { join } from 'path';

const android: { blockedPermissions?: string[] } = JSON.parse(
  readFileSync(join(__dirname, '..', 'app.json'), 'utf8'),
).expo.android;
const blocked = android.blockedPermissions ?? [];

describe('Android permissions', () => {
  it.each(['CAMERA', 'RECORD_AUDIO', 'SYSTEM_ALERT_WINDOW'])('blocks %s, which the app never uses', (name) => {
    expect(blocked).toContain(`android.permission.${name}`);
  });

  // usePhotoUpload asks for photo access and gives up when it's refused, so on
  // Android 12 and older blocking these would break changing your photo.
  it.each(['READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE'])('keeps %s for photo upload', (name) => {
    expect(blocked).not.toContain(`android.permission.${name}`);
  });
});
