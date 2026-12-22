import type { ExportColumn } from '../export/export-column.interface';
import type { SafeUser } from './users.service';

const STATUS_LABEL: Record<SafeUser['status'], string> = {
  ACTIVE: 'ใช้งาน',
  INACTIVE: 'ปิดใช้งาน',
};

/** Transliterated from apps/web/src/pages/management/UsersPage.tsx's `columns` array. */
export function buildUserExportColumns(
  roles: Map<string, { name: string; allZoneAccess: boolean }>,
  zoneMap: Map<string, string>,
): Array<ExportColumn<SafeUser>> {
  return [
    { key: 'username', header: 'ชื่อผู้ใช้งาน', value: (row) => row.username },
    { key: 'name', header: 'ชื่อ-นามสกุล', value: (row) => row.name },
    { key: 'email', header: 'อีเมล', value: (row) => row.email },
    {
      key: 'role',
      header: 'บทบาท',
      value: (row) => roles.get(row.roleId.toString())?.name ?? '-',
    },
    {
      key: 'zones',
      header: 'โซน',
      value: (row) => {
        if (roles.get(row.roleId.toString())?.allZoneAccess) {
          return 'ทุกโซน';
        }
        if (row.zoneIds.length === 0) {
          return 'ยังไม่ได้กำหนดโซน';
        }
        const names = row.zoneIds.flatMap(
          (id) => zoneMap.get(id.toString()) ?? [],
        );
        return names.join(', ') || '-';
      },
    },
    {
      key: 'status',
      header: 'สถานะ',
      value: (row) => STATUS_LABEL[row.status],
    },
  ];
}
