// Спокойный курсор: на какой точке он остановился. Пролёты, перетаскивание и прокрутка масштаба сюда не доходят.

/** Столько курсор должен пробыть на точке */
const REST = 60;
/** За это время он почти не сдвинулся, иначе это пролёт */
const SLOW = 8;
/** Столько ждём, прежде чем забыть точку. Дольше, чем REST: на соседнюю точку переходим сразу, без возврата */
const LEAVE = 90;

export class Steady {
  /** точка, о которой уже сказали */
  private told: string | null = null;
  private next: string | null = null;
  private from = { x: 0, y: 0 };
  private arriving: ReturnType<typeof setTimeout> | undefined;
  private leaving: ReturnType<typeof setTimeout> | undefined;
  private held = false;

  constructor(private tell: (id: string | null) => void) {}

  /** Курсор над точкой id, null: ни над чем */
  over(id: string | null, x: number, y: number) {
    if (this.held) return;
    if (id === this.told) return this.calm();
    if (this.told) this.leaving ??= setTimeout(() => this.say(null), LEAVE);
    if (id && id === this.next && this.arriving !== undefined && Math.hypot(x - this.from.x, y - this.from.y) <= SLOW) return;
    clearTimeout(this.arriving);
    this.next = id;
    this.from = { x, y };
    this.arriving = id ? setTimeout(() => this.say(id), REST) : undefined;
  }
  /** Карту двигают: что показано, то и остаётся */
  hold() {
    this.held = true;
    this.calm();
  }
  release() {
    this.held = false;
  }
  /** Карты больше нет: замолкаем */
  forget() {
    this.calm();
    this.told = null;
  }
  private say(id: string | null) {
    if (id) this.calm();
    else this.leaving = undefined;
    this.told = id;
    this.tell(id);
  }
  private calm() {
    clearTimeout(this.arriving);
    clearTimeout(this.leaving);
    this.arriving = this.leaving = undefined;
  }
}
