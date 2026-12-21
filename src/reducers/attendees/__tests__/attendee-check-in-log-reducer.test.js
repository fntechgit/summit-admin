import reducer, { formatActor } from "../attendee-check-in-log-reducer";
import {
  CLEAR_ATTENDEE_CHECK_IN_LOGS,
  REQUEST_ATTENDEE_CHECK_IN_LOGS,
  RECEIVE_ATTENDEE_CHECK_IN_LOGS
} from "../../../actions/attendee-check-in-log-actions";

const request = (requestId, extra = {}) => ({
  type: REQUEST_ATTENDEE_CHECK_IN_LOGS,
  payload: { order: "created", orderDir: -1, term: "", requestId, ...extra }
});

const receive = (requestId, logId = 1, extra = {}) => ({
  type: RECEIVE_ATTENDEE_CHECK_IN_LOGS,
  payload: {
    requestId,
    order: "created",
    orderDir: -1,
    term: "",
    ...extra,
    response: {
      data: [{ id: logId, action: "CHECKED_IN", created: 1700000000 }],
      current_page: 1,
      last_page: 1,
      total: 1
    }
  }
});

describe("attendeeCheckInLogReducer", () => {
  it("formats actor as member or falls back to client id", () => {
    expect(
      formatActor({
        actor: { first_name: "Ann", last_name: "Lee", email: "a@x.com" }
      })
    ).toBe("Ann Lee (a@x.com)");
    expect(formatActor({ actor: null, client_id: "scan-app" })).toBe(
      "scan-app"
    );
    expect(formatActor({})).toBe("N/A");
  });

  it("stores formatted logs and pagination on receive", () => {
    const requested = reducer(undefined, request(1));
    const state = reducer(requested, {
      type: RECEIVE_ATTENDEE_CHECK_IN_LOGS,
      payload: {
        requestId: 1,
        response: {
          data: [
            {
              id: 1,
              action: "CHECKED_OUT",
              source: "ADMIN_UI",
              reason: null,
              ip_address: "1.2.3.4",
              created: 1700000000,
              client_id: "admin"
            }
          ],
          current_page: 1,
          last_page: 3,
          total: 25
        }
      }
    });

    expect(state.logs).toHaveLength(1);
    expect(state.logs[0].reason).toBe("-");
    expect(state.logs[0].actor_email).toBe("admin");
    expect(state.lastPage).toBe(3);
    expect(state.totalLogs).toBe(25);
  });

  it("ignores the response of a superseded request", () => {
    let state = reducer(undefined, request(1));
    state = reducer(state, request(2, { term: "newer" }));

    // the older request finishes last
    state = reducer(state, receive(2, 22, { term: "newer" }));
    state = reducer(state, receive(1, 11));

    expect(state.logs.map((l) => l.id)).toEqual([22]);
    expect(state.term).toBe("newer");
  });

  it("ignores a response that arrives after the panel was cleared", () => {
    let state = reducer(undefined, request(1));
    state = reducer(state, { type: CLEAR_ATTENDEE_CHECK_IN_LOGS, payload: {} });

    state = reducer(state, receive(1));

    expect(state.logs).toEqual([]);
    expect(state.requestId).toBeNull();
  });

  it("does not show a previous attendee's logs on the next panel", () => {
    // attendee A is requested, the panel is cleared and attendee B requested
    let state = reducer(undefined, request(1));
    state = reducer(state, { type: CLEAR_ATTENDEE_CHECK_IN_LOGS, payload: {} });
    state = reducer(state, request(2));

    state = reducer(state, receive(1, 11)); // A answers late
    expect(state.logs).toEqual([]);

    state = reducer(state, receive(2, 22));
    expect(state.logs.map((l) => l.id)).toEqual([22]);
  });

  it("resets on clear", () => {
    const state = reducer(
      { logs: [{ id: 1 }], totalLogs: 1 },
      { type: CLEAR_ATTENDEE_CHECK_IN_LOGS, payload: {} }
    );
    expect(state.logs).toEqual([]);
  });

  it("keeps the previous term and order when a request does not succeed", () => {
    let state = reducer(undefined, request(1));
    state = reducer(
      state,
      receive(1, 11, { term: "ann", order: "action", orderDir: 1 })
    );

    // a new search is sent but never answered (failed request)
    state = reducer(
      state,
      request(2, { term: "bob", order: "created", orderDir: -1 })
    );

    expect(state.term).toBe("ann");
    expect(state.order).toBe("action");
    expect(state.orderDir).toBe(1);
    expect(state.logs.map((l) => l.id)).toEqual([11]);
  });

  it("snapshots the filters of the accepted response only", () => {
    const applied = { action: "CHECKED_OUT", dateFilter: [10, 20] };
    let state = reducer(undefined, request(1));
    state = reducer(state, receive(1, 11, { filters: applied }));
    expect(state.appliedFilters).toEqual(applied);

    // a request with other filters that is not answered changes nothing
    state = reducer(state, request(2));
    expect(state.appliedFilters).toEqual(applied);

    // a superseded response does not change it either
    state = reducer(state, request(3));
    state = reducer(
      state,
      receive(2, 22, { filters: { action: null, dateFilter: [0, 0] } })
    );
    expect(state.appliedFilters).toEqual(applied);

    state = reducer(
      state,
      receive(3, 33, { filters: { action: null, dateFilter: [0, 0] } })
    );
    expect(state.appliedFilters).toEqual({ action: null, dateFilter: [0, 0] });
  });
});
