import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

interface Segment {
  text: string;
  strong: boolean;
}

@Component({
  selector: 'app-rich',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (segment of segments(); track $index) {@if (segment.strong) {<strong>{{ segment.text }}</strong>} @else {{{ segment.text }}}}`,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class RichText {
  readonly text = input.required<string>();

  readonly segments = computed<Segment[]>(() =>
    this.text()
      .split('**')
      .map((piece, index) => ({ text: piece, strong: index % 2 === 1 }))
      .filter((segment) => segment.text.length > 0),
  );
}
