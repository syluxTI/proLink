import { InsightsService } from '../../core/insights/insights.service';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { animate, stagger } from 'animejs';
import type { ScrollSmoother } from 'gsap/ScrollSmoother';
import { AuthService } from '../../core/auth/auth.service';
import { MotionService } from '../../core/motion/motion';
import { PLATFORM_LIST } from '../../core/platforms/platforms';
import { BioScreen } from '../../shared/bio-screen/bio-screen';
import { DeviceFrame } from '../../shared/device-frame/device-frame';
import { MagneticDirective } from '../../shared/motion/magnetic.directive';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { PlatformIcon } from '../../shared/platform-icon/platform-icon';
import { Logo } from '../../shared/brand/logo';
import { Texture } from '../../shared/texture/texture';
import { AuroraScene } from '../../shared/scene/aurora-scene';
import { HeroScene } from '../../shared/scene/hero-scene';
import { ToastService } from '../../shared/toast/toast';
import { TopNav } from '../../shared/top-nav/top-nav';
import { demoBios } from './demo-data';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { PlatformTextService } from '../../core/platforms/platform-text';
import { ThemeService } from '../../core/theme/theme';
import { DEFAULT_TRIAL_DAYS } from '../../core/api/billing.types';

@Component({
  selector: 'app-landing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TopNav, Texture, Logo, DeviceFrame, BioScreen, PlatformIcon, AuroraScene, HeroScene, MagneticDirective, RevealDirective],
  templateUrl: './landing.html',
  styleUrl: './landing.scss',
})
export class Landing {
  private readonly themeService = inject(ThemeService);
  readonly auroraAccent = computed(() => (this.themeService.resolved() === 'light' ? '#0D0D0C' : '#F0EEE6'));

  readonly auth = inject(AuthService);
  private readonly insights = inject(InsightsService);
  private readonly toast = inject(ToastService);
  private readonly motion = inject(MotionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly i18n = inject(I18nService);
  readonly urls = inject(LocalizedRoutes);
  readonly platformText = inject(PlatformTextService);
  readonly t = this.i18n.t;
  readonly trialDays = DEFAULT_TRIAL_DAYS;
  readonly year = String(new Date().getFullYear());

  readonly demos = computed(() => demoBios(this.i18n, this.platformText));
  readonly platforms = [...PLATFORM_LIST, ...PLATFORM_LIST];
  readonly compact = computed(() => this.motion.compact());
  readonly storyIndex = signal(0);
  readonly storyDemo = computed(() => (this.storyIndex() + 1) % this.demos().length);
  readonly centerDemo = computed(() => (this.compact() ? 1 : this.storyDemo()));
  readonly heroLine1 = computed(() => this.t('landing.title.line1').split(' '));
  readonly heroLine2 = computed(() => this.t('landing.title.line2').split(' '));
  readonly heroAria = computed(() => `${this.t('landing.title.line1')} ${this.t('landing.title.line2')}`);
  readonly storySteps = computed(() =>
    [1, 2, 3].map((step) => ({
      title: this.t(`landing.story.step${step}.title`),
      text: this.t(`landing.story.step${step}.text`),
    })),
  );

  readonly heroTitle = viewChild<ElementRef<HTMLElement>>('heroTitle');
  readonly storySection = viewChild<ElementRef<HTMLElement>>('story');
  readonly storyDevice = viewChild<ElementRef<HTMLElement>>('storyDevice');
  readonly showcase = viewChild<ElementRef<HTMLElement>>('showcase');
  readonly wrapper = viewChild<ElementRef<HTMLElement>>('wrapper');
  readonly content = viewChild<ElementRef<HTMLElement>>('content');
  private smoother?: ScrollSmoother;

  private ctx?: gsap.Context;

  constructor() {
    afterNextRender(() => {
      this.insights.visit('LANDING');
      this.setupMotion();
    });
    this.destroyRef.onDestroy(() => {
      this.smoother?.kill();
      this.ctx?.revert();
    });
  }

  demoAction(): void {
    this.toast.show(this.t('landing.demoToast'));
  }

  scrollToStory(event: Event): void {
    const target = this.storySection()?.nativeElement;
    if (!target) return;
    event.preventDefault();
    if (this.smoother) {
      this.smoother.scrollTo(target, true, 'top 72px');
    } else {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  private setupMotion(): void {
    const root = this.host.nativeElement;
    const gsap = this.motion.gsap;
    const reduced = this.motion.reducedMotion();

    if (reduced) {
      this.setupCalmMotion();
      return;
    }

    const title = this.heroTitle()?.nativeElement;
    if (title) {
      const words = Array.from(title.querySelectorAll<HTMLElement>('.word'));
      animate(words, {
        y: ['110%', '0%'],
        rotate: [6, 0],
        opacity: [0, 1],
        delay: stagger(70, { start: 150 }),
        duration: 1100,
        ease: 'outExpo',
      });
      animate(root.querySelectorAll('.hero .intro'), {
        y: [24, 0],
        opacity: [0, 1],
        delay: stagger(110, { start: 550 }),
        duration: 900,
        ease: 'outCubic',
      });
    }

    const wrapper = this.wrapper()?.nativeElement;
    const content = this.content()?.nativeElement;
    if (wrapper && content && !this.compact()) {
      this.smoother = this.motion.smoother.create({
        wrapper,
        content,
        smooth: 1.3,
        effects: true,
        smoothTouch: false,
        normalizeScroll: false,
      });
    }

    this.ctx = gsap.context(() => {
      gsap.from('.showcase .phone', {
        y: 140,
        opacity: 0,
        rotateX: 18,
        stagger: 0.12,
        duration: 1.4,
        ease: 'power3.out',
        delay: 0.5,
        clearProps: 'opacity,transform',
      });

      const story = this.storySection()?.nativeElement;
      const storyDevice = this.storyDevice()?.nativeElement;
      const showcase = this.showcase()?.nativeElement;
      const center = root.querySelector<HTMLElement>('.showcase .phone.center');
      const sides = gsap.utils.toArray<HTMLElement>('.showcase .phone.side');
      const hint = root.querySelector<HTMLElement>('.showcase-hint');
      if (story && storyDevice && showcase && center && !this.compact()) {
        const navHeight = () => root.querySelector<HTMLElement>('app-top-nav .nav')?.offsetHeight ?? 56;
        const measure = () => {
          const from = center.getBoundingClientRect();
          const slot = storyDevice.getBoundingClientRect();
          const showcaseTop = showcase.getBoundingClientRect().top;
          const fromTopInShowcase = from.top - showcaseTop;
          const pinOffset = navHeight();
          const restTop = Math.max(pinOffset + 12, (window.innerHeight - slot.height) / 2 + pinOffset / 2);
          return {
            x: slot.left + slot.width / 2 - (from.left + from.width / 2),
            y: restTop + slot.height / 2 - (pinOffset + fromTopInShowcase + from.height / 2),
            scale: slot.width / from.width,
          };
        };
        this.motion.scrollTrigger.create({
          trigger: showcase,
          start: () => `top ${navHeight()}px`,
          endTrigger: story,
          end: 'bottom bottom',
          pin: true,
          pinSpacing: false,
          anticipatePin: 1,
          onToggle: (self) => showcase.classList.toggle('pinned', self.isActive),
        });
        gsap
          .timeline({
            defaults: { ease: 'none' },
            scrollTrigger: {
              trigger: showcase,
              start: () => `top ${navHeight()}px`,
              endTrigger: story,
              end: 'top 20%',
              scrub: 1.2,
              invalidateOnRefresh: true,
            },
          })
          .to(sides, { y: 220, autoAlpha: 0, duration: 0.45, stagger: 0.05 }, 0)
          .to(hint, { autoAlpha: 0, duration: 0.2 }, 0)
          .to(center, { x: () => measure().x, y: () => measure().y, scale: () => measure().scale, transformOrigin: '50% 50%', duration: 1 }, 0.05);
      } else if (showcase && center) {
        gsap
          .timeline({
            defaults: { ease: 'none' },
            scrollTrigger: { trigger: showcase, start: 'top 72%', end: 'bottom 28%', scrub: 0.9, invalidateOnRefresh: true },
          })
          .fromTo(center, { y: 40, scale: 0.94 }, { y: -26, scale: 1.06, transformOrigin: '50% 50%', duration: 1 }, 0)
          .to(hint, { autoAlpha: 0, duration: 0.3 }, 0.5);
      }

      if (story) {
        const steps = gsap.utils.toArray<HTMLElement>('.story-step', story);
        steps.forEach((step, index) => {
          this.motion.scrollTrigger.create({
            trigger: step,
            start: 'top 55%',
            end: 'bottom 55%',
            onToggle: (self) => {
              if (self.isActive) this.storyIndex.set(index);
            },
          });
        });
      }

      const marquee = gsap.to('.marquee-track', {
        xPercent: -50,
        ease: 'none',
        duration: 40,
        repeat: -1,
        paused: true,
      });
      const marqueeEl = root.querySelector('.marquee');
      if (marqueeEl) {
        const io = new IntersectionObserver(([entry]) => (entry?.isIntersecting ? marquee.play() : marquee.pause()), { rootMargin: '120px' });
        io.observe(marqueeEl);
        this.destroyRef.onDestroy(() => io.disconnect());
      }

      gsap.fromTo(
        '.final-sheen',
        { xPercent: -12 },
        {
          xPercent: 12,
          ease: 'none',
          scrollTrigger: { trigger: '.final', start: 'top bottom', end: 'bottom top', scrub: 0.6 },
        },
      );
    }, root);
  }

  private setupCalmMotion(): void {
    const root = this.host.nativeElement;
    const gsap = this.motion.gsap;

    this.ctx = gsap.context(() => {
      const hero = root.querySelectorAll('.hero .word, .hero .intro');
      if (hero.length > 0) gsap.fromTo(hero, { opacity: 0 }, { opacity: 1, duration: 0.5, stagger: 0.05, ease: 'none' });

      const alvos = gsap.utils.toArray<HTMLElement>('.showcase .phone, .story-step, .bento .tile, .final');
      alvos.forEach((alvo) => {
        gsap.fromTo(
          alvo,
          { opacity: 0 },
          {
            opacity: 1,
            duration: 0.45,
            ease: 'none',
            scrollTrigger: { trigger: alvo, start: 'top 88%', once: true },
          },
        );
      });

      const story = this.storySection()?.nativeElement;
      if (!story) return;
      const steps = gsap.utils.toArray<HTMLElement>('.story-step', story);
      steps.forEach((step, index) => {
        this.motion.scrollTrigger.create({
          trigger: step,
          start: 'top 55%',
          end: 'bottom 55%',
          onToggle: (self) => {
            if (self.isActive) this.storyIndex.set(index);
          },
        });
      });
    }, root);
  }
}
