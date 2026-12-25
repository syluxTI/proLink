import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

@Component({
  selector: 'app-slot-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading()) {
      <p class="spinner">...</p>
    } @else {
      <section class="publish-card">
        <ng-content select="[publishSlot]" />
      </section>
    }
  `,
})
class SlotHost {
  readonly loading = signal(true);
}

@Component({
  selector: 'app-slot-page',
  imports: [SlotHost],
  template: `
    <app-slot-host>
      <label publishSlot class="publish-state">{{ label }}</label>
    </app-slot-host>
  `,
})
class SlotPage {
  readonly label = 'Publicada';
}

describe('conteudo projetado no cartao de publicacao', () => {
  it('aparece quando a secao sai do estado de carregamento', () => {
    const fixture = TestBed.createComponent(SlotPage);
    fixture.detectChanges();

    const host = fixture.debugElement.children[0].componentInstance as SlotHost;
    expect(fixture.nativeElement.querySelector('.publish-state')).toBeNull();

    host.loading.set(false);
    fixture.detectChanges();

    const slot = fixture.nativeElement.querySelector('.publish-card .publish-state') as HTMLElement | null;
    expect(slot).not.toBeNull();
    expect(slot?.textContent?.trim()).toBe('Publicada');
  });
});
