import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonModal, IonTitle, IonToolbar } from '@ionic/angular';
import { closeOutline } from 'ionicons/icons';
import { SesionService } from '../../core/services/sesion.service';

@Component({
  standalone: true,
  selector: 'app-registro',
  imports: [FormsModule, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonModal, IonTitle, IonToolbar],
  templateUrl: './registro.component.html',
  styles: [`
    ion-modal { --width: min(100%, 450px); --height: min(100%, 640px); --border-radius: 18px; }
    ion-content { --background: var(--bs-papel); }
    form, .confirmacion { display: grid; gap: 14px; padding: 20px; color: var(--bs-tinta); }
    ion-button:not(.secundario):not(.cerrar) { --background: #17324d; }
    .error { color: var(--bs-peligro); margin: 0; }
    .secundario { --color: var(--bs-tinta); --border-color: var(--bs-borde); }
    .cerrar { --color: var(--bs-tinta); min-width: 44px; min-height: 44px; }
  `],
})
export class RegistroComponent {
  private readonly sesion = inject(SesionService);
  readonly iconoCerrar = closeOutline;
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
