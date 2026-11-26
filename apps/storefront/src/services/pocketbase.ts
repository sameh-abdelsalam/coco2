import PocketBase from 'pocketbase';

export const POCKETBASE_URL = typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1'
  ? `${window.location.protocol}//${window.location.hostname}:8090`
  : 'http://13.140.141.32:8090';

export const pb = new PocketBase(POCKETBASE_URL);

pb.autoCancellation(false);
