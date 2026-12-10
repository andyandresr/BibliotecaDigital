import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton, IonContent, IonInput } from '@ionic/angular';
import { RouterLink } from '@angular/router';
import { RegistroComponent } from './registro.component';
import { SesionService } from '../../core/services/sesion.service';

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  imports: [IonContent, IonButton, IonInput, FormsModule, RouterLink, RegistroComponent],
})
export class LoginPage {
  readonly sesion = inject(SesionService);
  readonly registroAbierto = signal(false);
  readonly enviando = signal(false);
  readonly error = signal('');
  correo = '';
  password = '';

  async iniciar(): Promise<void> {
    if (this.enviando()) return;
    this.error.set('');
    this.enviando.set(true);
    try {
      await this.sesion.iniciar(this.correo, this.password);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo iniciar sesión.');
    } finally {
      this.password = '';
      this.enviando.set(false);
    }
  }
}
