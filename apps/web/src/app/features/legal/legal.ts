import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { LEGAL_DOCUMENTS, type LegalDocument } from './legal.content';
import { TopNav } from '../../shared/top-nav/top-nav';
import { Texture } from '../../shared/texture/texture';
import { RevealDirective } from '../../shared/motion/reveal.directive';

@Component({
  selector: 'app-legal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TopNav, Texture, RevealDirective],
  templateUrl: './legal.html',
  styleUrl: './legal.scss',
})
export class Legal {
  private readonly route = inject(ActivatedRoute);

  private readonly slug = toSignal(this.route.data.pipe(map((data) => data['slug'] as string)), {
    initialValue: this.route.snapshot.data['slug'] as string,
  });

  readonly doc = computed<LegalDocument>(() => LEGAL_DOCUMENTS[this.slug()] ?? LEGAL_DOCUMENTS['privacidade']);

  readonly other = computed(() => (this.doc().slug === 'privacidade' ? LEGAL_DOCUMENTS['termos'] : LEGAL_DOCUMENTS['privacidade']));
}
