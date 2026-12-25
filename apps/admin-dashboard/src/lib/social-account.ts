const HOSTS: Record<string, string> = { facebook: '(facebook|fb)\\.com', instagram: 'instagram\\.com', tiktok: 'tiktok\\.com' };

/** An account the store can link to: empty, a name («@yourstore») or its address on its own platform. */
export const isSocialAccount = (platform: string, v: string) => !v || /^@?[\w.-]+$/.test(v) || new RegExp(`^(https?://)?([\\w-]+\\.)*${HOSTS[platform]}/\\S+$`, 'i').test(v);
