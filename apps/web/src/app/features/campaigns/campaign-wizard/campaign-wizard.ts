import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiErrorService } from '../../../core/api/api-errors';
import { GalleryService } from '../../../core/api/gallery.service';
import { UploadsService } from '../../../core/api/uploads.service';
import {
  AD_LANGUAGE_KEYS,
  AGE_STEPS,
  OBJECTIVE_KEYS,
  RADIUS_STEPS,
  type AdObjective,
} from '../../../core/ads/campaign';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ImageCropper } from '../../../shared/image-cropper/image-cropper';
import { ToastService } from '../../../shared/toast/toast';
import { PmaxCampaignService } from './pmax.service';
import type { PmaxDraftPayload, PmaxFormatKey, PmaxFormatSpec, PmaxRequirement, PmaxStepKey } from './pmax.types';

const BRAND_MAX = 25;
const THEME_MAX = 80;
const THEMES_MAX = 25;
const HEADLINE_MAX = 30;
const HEADLINE_COUNT = 5;
const LONG_MAX = 90;
const LONG_COUNT = 2;
const DESCRIPTION_MAX = [60, 90, 90];

const STEP_KEYS: PmaxStepKey[] = ['destination', 'audience', 'copy', 'images', 'budget', 'consent'];

const FORMATS: PmaxFormatSpec[] = [
  { key: 'landscape', aspect: 1.91, minWidth: 600, minHeight: 314 },
  { key: 'square', aspect: 1, minWidth: 300, minHeight: 300 },
  { key: 'logo', aspect: 1, minWidth: 128, minHeight: 128 },
];

const DAY_MS = 86_400_000;

@Component({
  selector: 'app-campaign-wizard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ImageCropper],
  templateUrl: './campaign-wizard.html',
  styleUrl: './campaign-wizard.scss',
  host: { '(focusin)': 'keepInView($event)' },
})
export class CampaignWizard {
  private readonly api = inject(PmaxCampaignService);
  private readonly uploads = inject(UploadsService);
  private readonly gallery = inject(GalleryService);
  private readonly errors = inject(ApiErrorService);
  private readonly toast = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly pageUrl = input('');
  readonly brandSuggestion = input('');
  readonly avatarUrl = input<string | null>(null);
  readonly creditCents = input(0);
  readonly minimumCents = input(0);

  readonly close = output<void>();
  readonly credits = output<void>();
  readonly published = output<void>();

  readonly steps = STEP_KEYS;
  readonly formats = FORMATS;
  readonly objectives = OBJECTIVE_KEYS;
  readonly languages = AD_LANGUAGE_KEYS;
  readonly ageSteps = AGE_STEPS;
  readonly radiusSteps = RADIUS_STEPS;
  readonly brandMax = BRAND_MAX;
  readonly themeMax = THEME_MAX;
  readonly themesMax = THEMES_MAX;
  readonly headlineMax = HEADLINE_MAX;
  readonly longMax = LONG_MAX;

  readonly step = signal(0);
  readonly showIssues = signal(false);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly publishing = signal(false);
  readonly generating = signal(false);
  readonly uploadingFormat = signal<PmaxFormatKey | null>(null);
  readonly openFormat = signal<PmaxFormatKey | null>(null);
  readonly publishError = signal<string | null>(null);
  readonly copyNote = signal<string | null>(null);
  readonly serverMissing = signal<PmaxRequirement[]>([]);
  readonly libraryLoaded = signal(false);
  readonly libraryUrls = signal<string[]>([]);
  readonly pendingCrop = signal<{ file: File; format: PmaxFormatKey } | null>(null);

  readonly urlConfirmed = signal(false);
  readonly brandName = signal('');
  readonly objective = signal<AdObjective | null>(null);
  readonly city = signal('');
  readonly region = signal('');
  readonly radiusKm = signal<number | null>(null);
  readonly language = signal<string | null>(null);
  readonly ageMin = signal<number | null>(null);
  readonly ageMax = signal<number | null>(null);
  readonly themes = signal<string[]>([]);
  readonly themeInput = signal('');
  readonly headlines = signal<string[]>(Array.from({ length: HEADLINE_COUNT }, () => ''));
  readonly longHeadlines = signal<string[]>(Array.from({ length: LONG_COUNT }, () => ''));
  readonly descriptions = signal<string[]>(['', '', '']);
  readonly images = signal<Record<PmaxFormatKey, string | null>>({ landscape: null, square: null, logo: null });
  readonly budgetInput = signal('');
  readonly startsAt = signal('');
  readonly endsAt = signal('');
  readonly consentBroadcast = signal(false);
  readonly consentRights = signal(false);
  readonly consentSpend = signal(false);

  readonly today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

  readonly stepKey = computed(() => STEP_KEYS[this.step()] ?? 'destination');
  readonly total = STEP_KEYS.length;
  readonly isLast = computed(() => this.step() === this.total - 1);

  readonly brandLength = computed(() => this.brandName().trim().length);
  readonly budgetCents = computed(() => {
    const raw = Number(this.budgetInput().replace(',', '.'));
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return this.i18n.toTransactionCents(raw);
  });
  readonly budgetLabel = computed(() => this.i18n.formatCurrency(this.budgetCents()));
  readonly creditLabel = computed(() => this.i18n.formatCurrency(this.creditCents()));
  readonly minimumLabel = computed(() => this.i18n.formatCurrency(this.minimumCents()));

  readonly days = computed(() => {
    const from = this.startsAt();
    const to = this.endsAt();
    if (!from || !to) return 0;
    const start = Date.parse(`${from}T00:00:00`);
    const end = Date.parse(`${to}T00:00:00`);
    if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 0;
    return Math.round((end - start) / DAY_MS) + 1;
  });

  readonly dailyCents = computed(() => {
    const days = this.days();
    if (days <= 0) return 0;
    return Math.floor(this.budgetCents() / days);
  });
  readonly dailyLabel = computed(() => this.i18n.formatCurrency(this.dailyCents()));

  readonly destinationIssues = computed<string[]>(() => {
    const issues: string[] = [];
    if (!this.pageUrl().trim()) issues.push(this.t('campaigns.wizard.destination.missingUrl'));
    if (!this.urlConfirmed()) issues.push(this.t('campaigns.wizard.destination.missingConfirm'));
    const brand = this.brandLength();
    if (brand === 0) issues.push(this.t('campaigns.wizard.destination.missingBrand'));
    else if (brand > BRAND_MAX) issues.push(this.t('campaigns.wizard.destination.brandTooLong', { total: BRAND_MAX }));
    return issues;
  });

  readonly audienceIssues = computed<string[]>(() => {
    const issues: string[] = [];
    if (!this.objective()) issues.push(this.t('campaigns.wizard.audience.missingObjective'));
    const hasCity = this.city().trim().length > 0;
    const hasRegion = this.region().trim().length > 0;
    if (!hasCity && !hasRegion) issues.push(this.t('campaigns.wizard.audience.missingPlace'));
    if (hasCity && this.radiusKm() === null) issues.push(this.t('campaigns.wizard.audience.missingRadius'));
    if (!this.language()) issues.push(this.t('campaigns.wizard.audience.missingLanguage'));
    const min = this.ageMin();
    const max = this.ageMax();
    if (min === null || max === null) issues.push(this.t('campaigns.wizard.audience.missingAge'));
    else if (min > max) issues.push(this.t('campaigns.wizard.audience.ageOrder'));
    const themes = this.themes();
    if (themes.length === 0) issues.push(this.t('campaigns.wizard.audience.missingThemes'));
    if (themes.length > THEMES_MAX) issues.push(this.t('campaigns.wizard.audience.themesTooMany', { total: THEMES_MAX }));
    if (themes.some((theme) => theme.length > THEME_MAX)) {
      issues.push(this.t('campaigns.wizard.audience.themeTooLong', { total: THEME_MAX }));
    }
    return issues;
  });

  readonly copyIssues = computed<string[]>(() => {
    const issues: string[] = [];
    const headlines = this.headlines();
    if (headlines.some((text) => text.trim().length === 0)) {
      issues.push(this.t('campaigns.wizard.copy.missingHeadlines', { total: HEADLINE_COUNT }));
    }
    if (headlines.some((text) => text.trim().length > HEADLINE_MAX)) {
      issues.push(this.t('campaigns.wizard.copy.headlineTooLong', { total: HEADLINE_MAX }));
    }
    const longs = this.longHeadlines();
    if (longs.some((text) => text.trim().length === 0)) {
      issues.push(this.t('campaigns.wizard.copy.missingLong', { total: LONG_COUNT }));
    }
    if (longs.some((text) => text.trim().length > LONG_MAX)) {
      issues.push(this.t('campaigns.wizard.copy.longTooLong', { total: LONG_MAX }));
    }
    const descriptions = this.descriptions();
    if (descriptions.some((text) => text.trim().length === 0)) {
      issues.push(this.t('campaigns.wizard.copy.missingDescriptions', { total: descriptions.length }));
    }
    if (descriptions.some((text, index) => text.trim().length > this.descriptionMax(index))) {
      issues.push(this.t('campaigns.wizard.copy.descriptionTooLong'));
    }
    return issues;
  });

  readonly imageIssues = computed<string[]>(() => {
    const current = this.images();
    return FORMATS.filter((format) => !current[format.key]).map((format) =>
      this.t('campaigns.wizard.images.missing', { format: this.t(`campaigns.wizard.images.${format.key}`) }),
    );
  });

  readonly budgetIssues = computed<string[]>(() => {
    const issues: string[] = [];
    const cents = this.budgetCents();
    if (cents <= 0) issues.push(this.t('campaigns.wizard.budget.missingAmount'));
    else if (this.minimumCents() > 0 && cents < this.minimumCents()) {
      issues.push(this.t('campaigns.wizard.budget.belowMinimum', { amount: this.minimumLabel() }));
    } else if (this.creditCents() > 0 && cents > this.creditCents()) {
      issues.push(this.t('campaigns.wizard.budget.overCredit', { amount: this.creditLabel() }));
    }
    if (!this.startsAt()) issues.push(this.t('campaigns.wizard.budget.missingStart'));
    if (!this.endsAt()) issues.push(this.t('campaigns.wizard.budget.missingEnd'));
    if (this.startsAt() && this.endsAt() && this.days() <= 0) issues.push(this.t('campaigns.wizard.budget.dateOrder'));
    if (this.startsAt() && this.startsAt() < this.today) issues.push(this.t('campaigns.wizard.budget.pastStart'));
    return issues;
  });

  readonly consentIssues = computed<string[]>(() => {
    const issues: string[] = [];
    if (!this.consentBroadcast()) issues.push(this.t('campaigns.wizard.consent.missingBroadcast'));
    if (!this.consentRights()) issues.push(this.t('campaigns.wizard.consent.missingRights'));
    if (!this.consentSpend()) issues.push(this.t('campaigns.wizard.consent.missingSpend'));
    return issues;
  });

  readonly issuesByStep = computed<string[][]>(() => [
    this.destinationIssues(),
    this.audienceIssues(),
    this.copyIssues(),
    this.imageIssues(),
    this.budgetIssues(),
    this.consentIssues(),
  ]);

  readonly stepIssues = computed(() => this.issuesByStep()[this.step()] ?? []);
  readonly allIssues = computed(() => this.issuesByStep().flat());
  readonly completed = computed(() => this.issuesByStep().map((issues) => issues.length === 0));
  readonly doneCount = computed(() => this.completed().filter(Boolean).length);
  readonly canAdvance = computed(() => this.stepIssues().length === 0);
  readonly canPublish = computed(() => this.allIssues().length === 0 && !this.publishing());
  readonly serverMessages = computed(() =>
    this.serverMissing().map((item) => {
      const custom = item.message?.trim();
      if (custom) return custom;
      const key = `campaigns.wizard.requirement.${item.code}`;
      const label = this.t(key);
      return label === key ? this.t('campaigns.wizard.requirement.unknown', { code: item.code }) : label;
    }),
  );

  readonly themeCount = computed(() => this.themes().length);
  readonly selectedLanguageLabel = computed(() => {
    const code = this.language();
    return code ? this.t(`ads.language.${code}`) : '';
  });
  readonly objectiveLabel = computed(() => {
    const value = this.objective();
    return value ? this.t(`ads.objective.${value}`) : '';
  });
  readonly placeLabel = computed(() => {
    const city = this.city().trim();
    const region = this.region().trim();
    const radius = this.radiusKm();
    const parts: string[] = [];
    if (city) parts.push(radius ? `${city} · ${this.t('campaign.brief.radiusOption', { count: radius })}` : city);
    if (region) parts.push(region);
    return parts.join(' · ');
  });
  readonly ageLabelSummary = computed(() => {
    const min = this.ageMin();
    const max = this.ageMax();
    if (min === null || max === null) return '';
    return `${min} - ${max}`;
  });

  constructor() {
    effect(() => {
      const suggestion = this.brandSuggestion().trim();
      if (suggestion && !untracked(this.brandName)) this.brandName.set(suggestion.slice(0, BRAND_MAX));
    });
    void this.load();
  }

  private async load(): Promise<void> {
    const base = this.i18n.locale().slice(0, 2);
    if (!this.language() && (AD_LANGUAGE_KEYS as readonly string[]).includes(base)) this.language.set(base);
    const [draft, missing] = await Promise.all([this.api.draft(), this.api.requirements()]);
    this.serverMissing.set(missing);
    if (draft) this.hydrate(draft);
    this.loading.set(false);
  }

  private hydrate(draft: NonNullable<Awaited<ReturnType<PmaxCampaignService['draft']>>>): void {
    if (draft.brandName) this.brandName.set(draft.brandName.slice(0, BRAND_MAX));
    if (draft.finalUrl) this.urlConfirmed.set(draft.finalUrl.trim() === this.pageUrl().trim());
    if (draft.objective) this.objective.set(draft.objective);
    if (draft.city) this.city.set(draft.city);
    if (draft.region) this.region.set(draft.region);
    if (typeof draft.radiusKm === 'number') this.radiusKm.set(draft.radiusKm);
    if (draft.language) this.language.set(draft.language);
    if (typeof draft.ageMin === 'number') this.ageMin.set(draft.ageMin);
    if (typeof draft.ageMax === 'number') this.ageMax.set(draft.ageMax);
    if (draft.searchThemes?.length) this.themes.set(draft.searchThemes.slice(0, THEMES_MAX));
    const copy = draft.copy;
    if (copy?.headlines?.length) this.headlines.set(this.fit(copy.headlines, HEADLINE_COUNT));
    if (copy?.longHeadlines?.length) this.longHeadlines.set(this.fit(copy.longHeadlines, LONG_COUNT));
    if (copy?.descriptions?.length) this.descriptions.set(this.fit(copy.descriptions, DESCRIPTION_MAX.length));
    const images = draft.images;
    if (images) {
      this.images.set({
        landscape: images.landscape ?? null,
        square: images.square ?? null,
        logo: images.logo ?? null,
      });
    }
    if (typeof draft.budgetCents === 'number' && draft.budgetCents > 0) {
      this.budgetInput.set(this.i18n.toDisplayAmount(draft.budgetCents).toFixed(2));
    }
    if (draft.startsAt) this.startsAt.set(draft.startsAt.slice(0, 10));
    if (draft.endsAt) this.endsAt.set(draft.endsAt.slice(0, 10));
    const consents = draft.consents;
    if (consents) {
      this.consentBroadcast.set(!!consents.broadcast);
      this.consentRights.set(!!consents.imageRights);
      this.consentSpend.set(!!consents.budgetSpend);
    }
  }

  private fit(values: string[], size: number): string[] {
    return Array.from({ length: size }, (_, index) => values[index] ?? '');
  }

  descriptionMax(index: number): number {
    return DESCRIPTION_MAX[index] ?? LONG_MAX;
  }

  stepLabel(key: PmaxStepKey): string {
    return this.t(`campaigns.wizard.step.${key}.title`);
  }

  stepHint(key: PmaxStepKey): string {
    return this.t(`campaigns.wizard.step.${key}.hint`);
  }

  stepState(index: number): 'done' | 'current' | 'todo' {
    if (index === this.step()) return 'current';
    return this.completed()[index] ? 'done' : 'todo';
  }

  ageLabel(age: number): string {
    return age === AGE_STEPS[AGE_STEPS.length - 1]
      ? this.t('campaign.brief.ageTop', { age })
      : this.t('campaign.brief.ageOption', { age });
  }

  formatName(key: PmaxFormatKey): string {
    return this.t(`campaigns.wizard.images.${key}`);
  }

  formatSpec(format: PmaxFormatSpec): string {
    return this.t(`campaigns.wizard.images.${format.key}Spec`, { width: format.minWidth, height: format.minHeight });
  }

  imageOf(key: PmaxFormatKey): string | null {
    return this.images()[key];
  }

  counter(value: string, total: number): string {
    return this.t('campaigns.wizard.counter', { count: value.trim().length, total });
  }

  over(value: string, total: number): boolean {
    return value.trim().length > total;
  }

  setBrand(value: string): void {
    this.brandName.set(value);
  }

  setHeadline(index: number, value: string): void {
    this.headlines.update((list) => list.map((item, position) => (position === index ? value : item)));
  }

  setLongHeadline(index: number, value: string): void {
    this.longHeadlines.update((list) => list.map((item, position) => (position === index ? value : item)));
  }

  setDescription(index: number, value: string): void {
    this.descriptions.update((list) => list.map((item, position) => (position === index ? value : item)));
  }

  addTheme(): void {
    const value = this.themeInput().trim().slice(0, THEME_MAX);
    if (!value) return;
    const current = this.themes();
    if (current.length >= THEMES_MAX) {
      this.toast.show(this.t('campaigns.wizard.audience.themesTooMany', { total: THEMES_MAX }));
      return;
    }
    if (current.some((theme) => theme.toLowerCase() === value.toLowerCase())) {
      this.themeInput.set('');
      return;
    }
    this.themes.set([...current, value]);
    this.themeInput.set('');
  }

  removeTheme(theme: string): void {
    this.themes.update((list) => list.filter((item) => item !== theme));
  }

  onThemeKey(event: Event): void {
    event.preventDefault();
    this.addTheme();
  }

  async generateCopy(): Promise<void> {
    if (this.generating()) return;
    this.generating.set(true);
    this.copyNote.set(null);
    try {
      const copy = await this.api.suggestCopy({
        finalUrl: this.pageUrl(),
        brandName: this.brandName().trim(),
        objective: this.objective(),
        language: this.language(),
        city: this.city().trim() || null,
        region: this.region().trim() || null,
        searchThemes: this.themes(),
      });
      if (!copy) {
        this.copyNote.set(this.t('campaigns.wizard.copy.generateError'));
        return;
      }
      if (copy.headlines.length) this.headlines.set(this.fit(copy.headlines, HEADLINE_COUNT));
      if (copy.longHeadlines.length) this.longHeadlines.set(this.fit(copy.longHeadlines, LONG_COUNT));
      if (copy.descriptions.length) this.descriptions.set(this.fit(copy.descriptions, DESCRIPTION_MAX.length));
      this.copyNote.set(this.t('campaigns.wizard.copy.generated'));
    } finally {
      this.generating.set(false);
    }
  }

  async toggleSource(key: PmaxFormatKey): Promise<void> {
    this.openFormat.set(this.openFormat() === key ? null : key);
    if (this.openFormat() && !this.libraryLoaded()) await this.loadLibrary();
  }

  private async loadLibrary(): Promise<void> {
    this.libraryLoaded.set(true);
    try {
      const page = await this.gallery.list('IMAGE');
      const urls = page.items
        .map((item) => item.url ?? item.thumbnailUrl)
        .filter((url): url is string => typeof url === 'string' && url.length > 0);
      this.libraryUrls.set(urls);
    } catch {
      this.libraryUrls.set([]);
    }
  }

  readonly sourceUrls = computed(() => {
    const avatar = this.avatarUrl();
    const urls = avatar ? [avatar, ...this.libraryUrls()] : this.libraryUrls();
    return Array.from(new Set(urls));
  });

  onFile(event: Event, key: PmaxFormatKey): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.toast.error(this.t('picker.error.typeImage'));
      return;
    }
    this.openFormat.set(null);
    this.pendingCrop.set({ file, format: key });
  }

  async pickExisting(url: string, key: PmaxFormatKey): Promise<void> {
    this.openFormat.set(null);
    try {
      const response = await fetch(url, { mode: 'cors' });
      const blob = await response.blob();
      const name = `${key}.png`;
      this.pendingCrop.set({ file: new File([blob], name, { type: blob.type || 'image/png' }), format: key });
    } catch {
      this.images.update((current) => ({ ...current, [key]: url }));
      this.toast.show(this.t('campaigns.wizard.images.cropUnavailable'));
    }
  }

  clearImage(key: PmaxFormatKey): void {
    this.images.update((current) => ({ ...current, [key]: null }));
  }

  cancelCrop(): void {
    this.pendingCrop.set(null);
  }

  cropAspect(): number {
    const pending = this.pendingCrop();
    if (!pending) return 1;
    return FORMATS.find((format) => format.key === pending.format)?.aspect ?? 1;
  }

  cropRound(): boolean {
    return false;
  }

  async useCrop(blob: Blob): Promise<void> {
    const pending = this.pendingCrop();
    this.pendingCrop.set(null);
    if (!pending) return;
    const spec = FORMATS.find((format) => format.key === pending.format);
    if (!spec) return;
    const size = await this.measure(blob);
    if (size && (size.width < spec.minWidth || size.height < spec.minHeight)) {
      this.toast.error(this.t('campaigns.wizard.images.tooSmall', { width: spec.minWidth, height: spec.minHeight }));
      return;
    }
    this.uploadingFormat.set(pending.format);
    try {
      const file = new File([blob], `${pending.format}.png`, { type: 'image/png' });
      const result = await this.uploads.upload('cover', file);
      this.images.update((current) => ({ ...current, [pending.format]: result.url }));
    } catch (error) {
      this.toast.error(this.errors.message(error, 'campaigns.wizard.images.uploadError'));
    } finally {
      this.uploadingFormat.set(null);
    }
  }

  private measure(blob: Blob): Promise<{ width: number; height: number } | null> {
    const view = this.document.defaultView;
    if (!view) return Promise.resolve(null);
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const image = new view.Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve({ width: image.naturalWidth, height: image.naturalHeight });
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      image.src = url;
    });
  }

  back(): void {
    if (this.step() === 0) {
      this.close.emit();
      return;
    }
    this.showIssues.set(false);
    this.step.update((value) => Math.max(0, value - 1));
    this.scrollTop();
  }

  async next(): Promise<void> {
    if (!this.canAdvance()) {
      this.showIssues.set(true);
      return;
    }
    this.showIssues.set(false);
    this.step.update((value) => Math.min(this.total - 1, value + 1));
    this.scrollTop();
    await this.persist();
    if (this.isLast()) this.serverMissing.set(await this.api.requirements());
  }

  goTo(index: number): void {
    if (index === this.step()) return;
    if (index < this.step() || this.completed().slice(0, index).every(Boolean)) {
      this.showIssues.set(false);
      this.step.set(index);
      this.scrollTop();
    }
  }

  private payload(): PmaxDraftPayload {
    return {
      finalUrl: this.pageUrl().trim(),
      brandName: this.brandName().trim(),
      objective: this.objective(),
      city: this.city().trim() || null,
      region: this.region().trim() || null,
      radiusKm: this.radiusKm(),
      language: this.language(),
      ageMin: this.ageMin(),
      ageMax: this.ageMax(),
      searchThemes: this.themes(),
      copy: {
        headlines: this.headlines().map((text) => text.trim()),
        longHeadlines: this.longHeadlines().map((text) => text.trim()),
        descriptions: this.descriptions().map((text) => text.trim()),
      },
      images: this.images(),
      budgetCents: this.budgetCents(),
      startsAt: this.startsAt() || null,
      endsAt: this.endsAt() || null,
      consents: {
        broadcast: this.consentBroadcast(),
        imageRights: this.consentRights(),
        budgetSpend: this.consentSpend(),
      },
    };
  }

  private async persist(): Promise<void> {
    this.saving.set(true);
    await this.api.saveQuietly(this.payload());
    this.saving.set(false);
  }

  async publish(): Promise<void> {
    if (!this.canPublish()) {
      this.showIssues.set(true);
      return;
    }
    this.publishing.set(true);
    this.publishError.set(null);
    try {
      await this.api.publish(this.payload());
      this.toast.success(this.t('campaigns.wizard.publishedToast'));
      this.published.emit();
    } catch (error) {
      this.publishError.set(this.errors.message(error, 'campaigns.wizard.publishError'));
      this.serverMissing.set(await this.api.requirements());
    } finally {
      this.publishing.set(false);
    }
  }

  keepInView(event: FocusEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target || typeof target.scrollIntoView !== 'function') return;
    const view = this.document.defaultView;
    if (!view) return;
    view.setTimeout(() => target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 260);
  }

  private scrollTop(): void {
    const view = this.document.defaultView;
    if (!view) return;
    view.setTimeout(() => {
      const anchor = this.document.querySelector('.wizard-head');
      anchor?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 40);
  }
}
