import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular/lazy';
import { StudentSearchModule } from '../admin/shared/student-search/student-search.module';
import { SharedPublicModule } from '../shared/shared-public.module';
import { AttendancePage } from './attendance.page';
import { LiveClockComponent } from './live-clock.component';
import { OfficerDashboardPage } from './officer-dashboard.page';
import { OfficerDutyAlertComponent } from './officer-duty-alert.component';
import { OfficerSchedulePage } from './officer-schedule.page';

@NgModule({
  declarations: [
    OfficerDashboardPage,
    OfficerSchedulePage,
    AttendancePage,
    LiveClockComponent,
    OfficerDutyAlertComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    SharedPublicModule,
    StudentSearchModule,
    RouterModule.forChild([
      { path: 'dashboard', component: OfficerDashboardPage },
      { path: 'schedule', component: OfficerSchedulePage },
      { path: 'attendance', component: AttendancePage },
    ]),
  ],
})
export class OfficerPagesModule {}
