import type { SharedGroup } from './areaTypes';

/** The group an expense starts with: where most people share. One without anybody else has nothing to share yet. */
export const startGroup = <T extends Pick<SharedGroup, 'people'>>(groups: T[]): T =>
  groups.reduce((best, group) => (group.people.length > best.people.length ? group : best));
