import { Routes } from '@angular/router';
import { adminGuard, officerGuard, officerOrAdminGuard, studentGuard } from './auth.service';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  { path: 'home', loadChildren: () => import('./pages/home.module').then((m) => m.HomePageModule) },
  { path: 'capstones', loadChildren: () => import('./pages/catalog.module').then((m) => m.CatalogPageModule) },
  { path: 'reserve', canActivate: [studentGuard], loadChildren: () => import('./pages/reserve.module').then((m) => m.ReservePageModule) },
  {
    path: 'my-duties',
    canActivate: [studentGuard],
    loadChildren: () => import('./pages/my-duties.module').then((m) => m.MyDutiesPageModule),
  },
  { path: 'login', loadChildren: () => import('./pages/login.module').then((m) => m.LoginPageModule) },
  {
    path: 'officer',
    canActivate: [officerGuard],
    loadChildren: () => import('./pages/officer.module').then((m) => m.OfficerPagesModule),
  },
  {
    path: 'attendance',
    redirectTo: 'officer/attendance',
    pathMatch: 'full',
  },
  {
    path: 'analytics',
    canActivate: [officerOrAdminGuard],
    loadChildren: () => import('./pages/analytics.module').then((m) => m.AnalyticsPageModule),
  },
  { path: 'admin', pathMatch: 'full', redirectTo: 'admin/students' },
  ...(['students', 'schedule', 'records'] as const).map((path) => ({
    path,
    pathMatch: 'full' as const,
    redirectTo: 'admin/' + path,
  })),
  { path: 'admin-login', redirectTo: 'login', pathMatch: 'full' },
  {
    path: 'admin/students',
    canActivate: [adminGuard],
    loadChildren: () => import('./admin/pages/students/students.module').then((m) => m.StudentsPageModule),
  },
  {
    path: 'admin/schedule',
    canActivate: [adminGuard],
    loadChildren: () => import('./admin/pages/schedule/schedule.module').then((m) => m.SchedulePageModule),
  },
  {
    path: 'admin/records',
    canActivate: [adminGuard],
    loadChildren: () => import('./admin/pages/records/records.module').then((m) => m.RecordsPageModule),
  },
  { path: '**', redirectTo: 'home' },
];
