import { Injectable } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';

/** What a listening device is told. It is a nudge, not the payload: the
 *  client answers by refetching its own family query. */
export interface GroupEvent {
  type: 'family';
  at: string;
}

/**
 * Fan-out of family changes to every open stream of that family.
 *
 * In-process on purpose: the API is a single process today, and the client
 * keeps a 15 s refetch as the safety net, so a second replica would only make
 * the update slightly slower on devices connected to the other one — never
 * lose it. Redis pub/sub is the upgrade path if the API is ever scaled out.
 */
@Injectable()
export class GroupEventsService {
  private readonly channels = new Map<number, Set<Subject<GroupEvent>>>();

  /** One stream per open connection, removed when the client disconnects. */
  stream(groupId: number): Observable<GroupEvent> {
    return new Observable<GroupEvent>((subscriber) => {
      const subject = new Subject<GroupEvent>();
      const channel = this.channels.get(groupId) ?? new Set<Subject<GroupEvent>>();
      channel.add(subject);
      this.channels.set(groupId, channel);

      const subscription = subject.subscribe(subscriber);

      return () => {
        subscription.unsubscribe();
        subject.complete();
        const current = this.channels.get(groupId);
        current?.delete(subject);
        if (current && current.size === 0) {
          this.channels.delete(groupId);
        }
      };
    });
  }

  /** Tells every device of one family that its membership or sharing moved. */
  publish(groupId: number): void {
    const channel = this.channels.get(groupId);
    if (!channel) return;
    const event: GroupEvent = { type: 'family', at: new Date().toISOString() };
    for (const subject of channel) {
      subject.next(event);
    }
  }
}
