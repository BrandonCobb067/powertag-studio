export function initialDriveLink(storage) {
  return storage.getItem('driveLink') ?? '';
}
