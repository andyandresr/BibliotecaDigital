import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton, IonContent, IonHeader, IonInput, IonModal, IonTitle, IonToolbar } from '@ionic/angular';
import { SesionService } from '../../core/services/sesion.service';

@Component({
  standalone: true,
  selector: 'app-registro',
  imports: [FormsModule, IonButton, IonContent, IonHeader, IonInput, IonModal, IonTitle, IonToolbar],
  templateUrl: './registro.component.html',
  styles: [`
    ion-modal { --width: min(100%, 450px); --height: min(100%, 640px); --border-radius: 18px; }
    ion-content { --background: #f7f4ed; }
    form, .confirmacion { display: grid; gap: 14px; padding: 20px; color: #17324d; }
    ion-button { --background: #17324d; }
    .error { color: #912d24; margin: 0; }
    ion-button.secundario { --color: #17324d; }
  `],
})
export class RegistroComponent {
  private readonly sesion = inject(SesionService);
  readonly abierto = input(false);
  readonly cerrada = output<void>();
  readonly enviado = signal(false);
  readonly trabajando = signal(false);
  readonly error = signal('');
  nombre = '';
  correo = '';
  password = '';
  confirmar = '';

  async enviar(): Promise<void> {
    if (this.trabajando() || this.enviado()) return;
    this.error.set('');
    if (this.password !== this.confirmar) {
      this.error.set('Las contraseñas no coinciden.');
      return;
    }
    this.trabajando.set(true);
    try {
      await this.sesion.registrar(this.nombre, this.correo, this.password);
      this.enviado.set(true);
      this.password = '';
      this.confirmar = '';
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo completar el registro.');
    } finally {
      this.trabajando.set(false);
    }
  }

  alCerrar(): void {
    this.password = '';
    this.confirmar = '';
    this.error.set('');
    this.cerrada.emit();
  }

  otroCorreo(): void {
    this.error.set('');
    this.enviado.set(false);
  }
}
