import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { legalLanguageFor, loadLegalDocuments, type LegalLibrary, type LegalSlug } from '../../core/i18n/legal';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { LOCALES, type LocaleCode } from '../../core/i18n/locales';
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
  private readonly urls = inject(LocalizedRoutes);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  readonly year = String(new Date().getFullYear());

  private readonly slug = toSignal(this.route.data.pipe(map((data) => data['slug'] as LegalSlug)), {
    initialValue: this.route.snapshot.data['slug'] as LegalSlug,
  });

  private readonly library = signal<LegalLibrary | null>(null);

  readonly doc = computed(() => this.library()?.[this.slug()] ?? null);
  readonly other = computed(() => {
    const library = this.library();
    if (!library) return null;
    return this.slug() === 'privacidade' ? library.termos : library.privacidade;
  });
  readonly alternateUrl = computed(() => this.urls.path(this.slug() === 'privacidade' ? 'terms' : 'privacy'));
  readonly translated = computed(() => LOCALES[this.i18n.locale()].language !== 'pt');
  readonly docLanguage = computed(() => legalLanguageFor(this.i18n.locale()));
  readonly docDir = computed(() => 'ltr');

  constructor() {
    effect(() => {
      const locale = this.i18n.locale();
      untracked(() => void this.load(locale));
    });
  }

  private async load(locale: LocaleCode): Promise<void> {
    const library = await loadLegalDocuments(locale);
    this.library.set(library);
  }
}
