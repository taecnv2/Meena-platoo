import { Types } from 'mongoose';
import { buildUserExportColumns } from './user-export.columns';
import type { SafeUser } from './users.service';

it('exports the zones a user can really reach', () => {
  const [owner, manager, kitchen] = [1, 2, 3].map(() => new Types.ObjectId());
  const zones = buildUserExportColumns(
    new Map([
      [owner.toString(), { name: 'OWNER', allZoneAccess: true }],
      [manager.toString(), { name: 'MANAGER', allZoneAccess: false }],
    ]),
    new Map([[kitchen.toString(), 'ครัว']]),
  ).find((column) => column.key === 'zones');
  const of = (roleId: Types.ObjectId, zoneIds: Types.ObjectId[]) =>
    zones?.value({ roleId, zoneIds } as SafeUser);
  expect(of(owner, [])).toBe('ทุกโซน');
  expect(of(manager, [kitchen])).toBe('ครัว');
  expect(of(manager, [])).toBe('ยังไม่ได้กำหนดโซน');
});
