import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular/lazy';
import { SharedPublicModule } from '../shared/shared-public.module';
import { CatalogPage } from './catalog.page';

@NgModule({
  declarations: [CatalogPage],
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    SharedPublicModule,
    RouterModule.forChild([{ path: '', component: CatalogPage }]),
  ],
})
export class CatalogPageModule {}
