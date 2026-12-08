import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { IonicModule } from '@ionic/angular/lazy';
import { StudentSearchComponent } from './student-search.component';

@NgModule({
  declarations: [StudentSearchComponent],
  imports: [CommonModule, IonicModule],
  exports: [StudentSearchComponent],
})
export class StudentSearchModule {}
