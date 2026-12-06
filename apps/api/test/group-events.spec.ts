import { GroupEventsService } from '@application/group/group-events.service';

/**
 * The fan-out that makes a join visible on the other devices without a
 * reload: every open stream of one family hears the nudge, and the streams of
 * another family (or a closed one) do not.
 */
describe('GroupEventsService', () => {
  it('notifies every open stream of the family', () => {
    const events = new GroupEventsService();
    const first: unknown[] = [];
    const second: unknown[] = [];

    const firstSub = events.stream(7).subscribe((event) => first.push(event));
    const secondSub = events.stream(7).subscribe((event) => second.push(event));

    events.publish(7);

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(first[0]).toMatchObject({ type: 'family' });

    firstSub.unsubscribe();
    secondSub.unsubscribe();
  });

  it('distinguishes a shared-data nudge from a family change', () => {
    const events = new GroupEventsService();
    const received: unknown[] = [];
    const sub = events.stream(7).subscribe((event) => received.push(event));

    events.publish(7, 'data');

    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ type: 'data' });

    sub.unsubscribe();
  });

  it('leaves other families and closed streams alone', () => {
    const events = new GroupEventsService();
    const mine: unknown[] = [];
    const other: unknown[] = [];
    const closed: unknown[] = [];

    const mineSub = events.stream(7).subscribe((event) => mine.push(event));
    const otherSub = events.stream(8).subscribe((event) => other.push(event));
    const closedSub = events.stream(7).subscribe((event) => closed.push(event));
    closedSub.unsubscribe();

    events.publish(7);

    expect(mine).toHaveLength(1);
    expect(other).toHaveLength(0);
    expect(closed).toHaveLength(0);

    mineSub.unsubscribe();
    otherSub.unsubscribe();
  });
});
