import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService, adminGuard, officerGuard, officerOrAdminGuard } from './auth.service';
import { DataService } from './data.service';
import { LibraryDataService, fromKey, toKey } from './admin/services/library-data.service';

describe('Unified roles and library workflow', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('isolates admin and officer routes and clears access on logout', () => {
    const auth = TestBed.inject(AuthService);
    const check = (guard: typeof adminGuard) =>
      TestBed.runInInjectionContext(() => guard({} as never, {} as never));
    expect(check(adminGuard)).not.toBe(true);
    expect(check(officerOrAdminGuard)).not.toBe(true);
    auth.signInDemo('student', 'student');
    expect(check(adminGuard)).not.toBe(true);
    expect(check(officerGuard)).not.toBe(true);
    expect(check(officerOrAdminGuard)).not.toBe(true);
    auth.signInDemo('officer', 'officer');
    expect(check(officerGuard)).toBe(true);
    expect(check(officerOrAdminGuard)).toBe(true);
    expect(check(adminGuard)).not.toBe(true);
    auth.signOut();
    expect(check(officerGuard)).not.toBe(true);
    expect(check(officerOrAdminGuard)).not.toBe(true);
    expect(check(adminGuard)).not.toBe(true);
  });

  it('validates date keys, allows Saturdays, rejects Sundays and past dates, and rejects empty public reservations', async () => {
    const ds = TestBed.inject(DataService);
    const admin = TestBed.inject(LibraryDataService);
    expect(toKey(fromKey('2026-10-21'))).toBe('2026-10-21');
    expect(await ds.reserve(new Date(2020, 0, 1), 'Past', 'BSIT')).toBe(false);
    expect(await admin.addBooking('2020-01-01', 'missing-id')).toBe(false);
    const sunday = new Date(2099, 0, 1);
    while (sunday.getDay() !== 0) sunday.setDate(sunday.getDate() + 1);
    expect(await ds.reserve(sunday, 'Sunday', 'BSIT')).toBe(false);
    const saturday = new Date(2099, 0, 1);
    while (saturday.getDay() !== 6) saturday.setDate(saturday.getDate() + 1);
    expect(admin.isClosedDay(saturday)).toBe(false);
    expect(admin.isClosedDay(sunday)).toBe(true);
    const cells = ds.monthCells(saturday.getFullYear(), saturday.getMonth()).filter(Boolean);
    const satCell = cells.find((c) => c!.day === saturday.getDate());
    const sunCell = cells.find((c) => c!.day === sunday.getDate());
    expect(satCell?.off).toBe(false);
    expect(sunCell?.off).toBe(true);
    expect(await ds.reserve(new Date(2099, 0, 5), '', 'BSIT')).toBe(false);
  });
});
