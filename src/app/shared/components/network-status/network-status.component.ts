
import { Component } from '@angular/core';
import { AsyncPipe } from '@angular/common';

import { NetworkService } from '../../../core/services/network.service';

@Component({
  selector: 'app-network-status',
  standalone: true,
  imports: [AsyncPipe],
  templateUrl: './network-status.component.html',
  styleUrl: './network-status.component.scss'
})
export class NetworkStatusComponent {

  readonly estado$ = this.networkService.estado$;

  constructor(
    private readonly networkService: NetworkService
  ) {}

}
