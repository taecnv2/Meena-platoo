import { planRolePermissions } from './role-seed.util';

describe('planRolePermissions', () => {
  const base = {
    defaults: ['a.read', 'a.update', 'new.read'],
    newCodes: new Set(['new.read', 'other.read']),
    isOwner: false,
    reset: false,
  };

  it('gives a role that does not exist yet its defaults', () => {
    expect(planRolePermissions({ ...base, current: null })).toEqual(
      base.defaults,
    );
  });

  it('keeps what the restaurant granted and only adds permissions new in this release', () => {
    // a.update was taken away and extra.approve given: both stay that way.
    expect(
      planRolePermissions({ ...base, current: ['a.read', 'extra.approve'] }),
    ).toEqual(['a.read', 'extra.approve', 'new.read']);
  });

  it('changes nothing when the release adds nothing', () => {
    const current = ['a.read', 'extra.approve'];
    expect(
      planRolePermissions({ ...base, current, newCodes: new Set() }),
    ).toEqual(current);
  });

  it('always completes the owner', () => {
    expect(
      planRolePermissions({
        ...base,
        current: ['a.read'],
        newCodes: new Set(),
        isOwner: true,
      }),
    ).toEqual(['a.read', 'a.update', 'new.read']);
  });

  it('goes back to the defaults only when asked', () => {
    expect(
      planRolePermissions({ ...base, current: ['extra.approve'], reset: true }),
    ).toEqual(base.defaults);
  });
});
