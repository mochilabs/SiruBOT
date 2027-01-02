import { createKeyAuthHook } from '@sirubot/app-kit';

/** 키가 없으면 던져서 기동을 막아요. */
export const installAuth = (key: string | undefined) => createKeyAuthHook({ key, appName: 'Crawler', excludePaths: ['/health'] });
