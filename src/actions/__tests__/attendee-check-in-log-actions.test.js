/**
 * @jest-environment jsdom
 */
import configureStore from "redux-mock-store";
import thunk from "redux-thunk";
import flushPromises from "flush-promises";
import {
  getRequest,
  START_LOADING,
  STOP_LOADING
} from "openstack-uicore-foundation/lib/utils/actions";
import {
  getAttendeeCheckInLogs,
  clearAttendeeCheckInLogs,
  REQUEST_ATTENDEE_CHECK_IN_LOGS,
  RECEIVE_ATTENDEE_CHECK_IN_LOGS
} from "../attendee-check-in-log-actions";
import * as methods from "../../utils/methods";

jest.mock("openstack-uicore-foundation/lib/utils/actions", () => ({
  __esModule: true,
  ...jest.requireActual("openstack-uicore-foundation/lib/utils/actions"),
  getRequest: jest.fn(),
  getCSV: jest.fn()
}));

// mimics the uicore getRequest: dispatches the request action built from the
// 5th argument and hands the receive action creator the { response } shape
const getRequestMock =
  (requestCreator, receiveCreator, _url, _errorHandler, requestPayload) =>
  () =>
  (dispatch) => {
    dispatch(requestCreator(requestPayload));
    return new Promise((resolve) => {
      dispatch(receiveCreator({ response: { data: [] } }));
      resolve();
    });
  };

describe("attendee check-in log actions", () => {
  beforeEach(() => {
    window.API_BASE_URL = "http://api.test";
    jest.spyOn(methods, "getAccessTokenSafely").mockResolvedValue("token");
    getRequest.mockReset();
    getRequest.mockImplementation(getRequestMock);
  });

  afterEach(() => jest.restoreAllMocks());

  const run = async (store, ...args) => {
    await store.dispatch(getAttendeeCheckInLogs(...args));
    await flushPromises();
    return store.getActions();
  };

  it("dispatches the request, its response and clears the loader", async () => {
    const store = configureStore([thunk])({
      currentSummitState: { currentSummit: { id: 7 } }
    });

    const actions = await run(store, 5);

    expect(actions.map((a) => a.type)).toEqual([
      START_LOADING,
      REQUEST_ATTENDEE_CHECK_IN_LOGS,
      RECEIVE_ATTENDEE_CHECK_IN_LOGS,
      STOP_LOADING
    ]);
    expect(actions[2].payload.response).toEqual({ data: [] });
  });

  it("sends what the logs were requested with along the response", async () => {
    const store = configureStore([thunk])({
      currentSummitState: { currentSummit: { id: 7 } }
    });

    const filters = { action: "CHECKED_IN", dateFilter: [1, 2] };
    const actions = await run(store, 5, "ann", 2, 10, "action", 1, filters);

    const received = actions.find(
      (a) => a.type === RECEIVE_ATTENDEE_CHECK_IN_LOGS
    );
    expect(received.payload).toMatchObject({
      term: "ann",
      order: "action",
      orderDir: 1,
      filters
    });
  });

  it("settles without rejecting when the request fails", async () => {
    getRequest.mockImplementation(
      () => () => (dispatch) =>
        // uicore: the error handler runs, then the promise rejects with
        // { err, res, dispatch, state }, not an Error
        // eslint-disable-next-line prefer-promise-reject-errors
        Promise.reject({ err: { status: 500 }, dispatch })
    );
    const store = configureStore([thunk])({
      currentSummitState: { currentSummit: { id: 7 } }
    });

    await expect(
      store.dispatch(getAttendeeCheckInLogs(5))
    ).resolves.toBeUndefined();
    await flushPromises();

    expect(store.getActions().map((a) => a.type)).toEqual([
      START_LOADING,
      STOP_LOADING
    ]);
  });

  describe("while the request is in flight", () => {
    // getRequest whose response is held until answer() is called
    const pendingRequests = () => {
      const answers = [];
      getRequest.mockImplementation(
        (requestCreator, receiveCreator, _url, _errorHandler, payload) =>
          () =>
          (dispatch) => {
            dispatch(requestCreator(payload));
            return new Promise((resolve) => {
              answers.push((data) => {
                dispatch(receiveCreator({ response: { data } }));
                resolve();
              });
            });
          }
      );
      return answers;
    };
    const received = (store) =>
      store
        .getActions()
        .filter((a) => a.type === RECEIVE_ATTENDEE_CHECK_IN_LOGS)
        .map((a) => a.payload.response.data);

    it("drops the response of a request superseded by a newer one", async () => {
      const answers = pendingRequests();
      const store = configureStore([thunk])({
        currentSummitState: { currentSummit: { id: 7 } }
      });

      const first = store.dispatch(getAttendeeCheckInLogs(5, "ann"));
      await flushPromises();
      const second = store.dispatch(getAttendeeCheckInLogs(5, "bob"));
      await flushPromises();

      answers[1](["bob"]);
      answers[0](["ann"]); // the older one finishes last
      await Promise.all([first, second]);
      await flushPromises();

      expect(received(store)).toEqual([["bob"]]);
      // the loader is cleared once, by the current request
      expect(
        store.getActions().filter((a) => a.type === STOP_LOADING)
      ).toHaveLength(1);
    });

    it("drops a response that arrives after the panel was cleared", async () => {
      const answers = pendingRequests();
      const store = configureStore([thunk])({
        currentSummitState: { currentSummit: { id: 7 } }
      });

      const pending = store.dispatch(getAttendeeCheckInLogs(5)); // attendee A
      await flushPromises();
      store.dispatch(clearAttendeeCheckInLogs());
      answers[0](["A"]);
      await pending;
      await flushPromises();

      expect(received(store)).toEqual([]);
    });
  });

  describe("while waiting for the access token", () => {
    const deferred = () => {
      let resolve;
      const promise = new Promise((r) => {
        resolve = r;
      });
      return { promise, resolve };
    };
    const requests = (store) =>
      store
        .getActions()
        .filter((a) => a.type === REQUEST_ATTENDEE_CHECK_IN_LOGS);

    it("does not fire a request for a panel that was cleared meanwhile", async () => {
      const token = deferred();
      methods.getAccessTokenSafely.mockReturnValueOnce(token.promise);
      const store = configureStore([thunk])({
        currentSummitState: { currentSummit: { id: 7 } }
      });

      const pending = store.dispatch(getAttendeeCheckInLogs(5));
      store.dispatch(clearAttendeeCheckInLogs());
      token.resolve("token");
      await pending;
      await flushPromises();

      expect(requests(store)).toHaveLength(0);
      expect(getRequest).not.toHaveBeenCalled();
    });

    it("keeps the call order when an older request resumes last", async () => {
      const token = deferred();
      methods.getAccessTokenSafely.mockReturnValueOnce(token.promise);
      const store = configureStore([thunk])({
        currentSummitState: { currentSummit: { id: 7 } }
      });

      const first = store.dispatch(getAttendeeCheckInLogs(5)); // attendee A
      await store.dispatch(getAttendeeCheckInLogs(6)); // attendee B
      token.resolve("token");
      await first;
      await flushPromises();

      // only the newest one went out, the older one must not override it
      expect(requests(store)).toHaveLength(1);
      expect(getRequest).toHaveBeenCalledTimes(1);
    });
  });
});
