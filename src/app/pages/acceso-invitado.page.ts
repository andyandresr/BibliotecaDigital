import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';

@Component({
  standalone: true,
  imports: [IonButton, IonContent, RouterLink],
  template: `
    <ion-content>
      <main class="invitado-page">
        <h1>{{ tipo === 'perfil' ? 'Mi perfil' : tipo === 'favoritos' ? 'Mis favoritos' : 'Mis préstamos' }}</h1>
        @if (tipo === 'perfil') {
          <img class="invitado-icono" src="assets/images/perfil/tab-perfil.svg" alt="" />
          <h2>Invitado</h2>
          <p>Puedes seguir explorando el catálogo sin una cuenta.</p>
        } @else {
          <p>{{ tipo === 'favoritos' ? 'Aún no tienes favoritos.' : 'Aún no tienes préstamos.' }}</p>
          <p>Inicia sesión para usar esta función.</p>
        }
        <ion-button routerLink="/login">{{ tipo === 'perfil' ? 'Identificarse' : 'Iniciar sesión' }}</ion-button>
      </main>
    </ion-content>
  `,
  styles: [`
    .invitado-page { width: min(100%, 650px); margin-inline: auto; padding: 28px 22px; color: #17324d; }
    ion-content { --background: #f7f4ed; }
    .invitado-icono { width: 54px; height: 54px; margin-block-start: 8px; }
    ion-button { --background: #17324d; }
  `]
})
export class AccesoInvitadoPage {
  readonly tipo = inject(ActivatedRoute).snapshot.data['seccion'];
}
