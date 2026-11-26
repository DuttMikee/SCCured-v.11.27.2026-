import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular/lazy';
import { SharedPublicModule } from '../shared/shared-public.module';
import { AnalyticsPage } from './analytics.page';

@NgModule({
  declarations: [AnalyticsPage],
  imports: [
    CommonModule,
    ReactiveFormsModule,
    IonicModule,
    SharedPublicModule,
    RouterModule.forChild([{ path: '', component: AnalyticsPage }]),
  ],
})
export class AnalyticsPageModule {}
