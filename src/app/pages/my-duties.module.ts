import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular/lazy';
import { SharedPublicModule } from '../shared/shared-public.module';
import { MyDutiesPage } from './my-duties.page';

@NgModule({
  declarations: [MyDutiesPage],
  imports: [CommonModule, IonicModule, SharedPublicModule, RouterModule.forChild([{ path: '', component: MyDutiesPage }])],
})
export class MyDutiesPageModule {}
