import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular/lazy';
import { AppFooter, AppHeader } from './layout';

@NgModule({
  declarations: [AppHeader, AppFooter],
  imports: [CommonModule, IonicModule, RouterModule],
  exports: [AppHeader, AppFooter],
})
export class SharedPublicModule {}
