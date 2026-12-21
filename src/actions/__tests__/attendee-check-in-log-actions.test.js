/**
 * @jest-environment jsdom
 */
import configureStore from "redux-mock-store";
import thunk from "redux-thunk";
import flushPromises from "flush-promises";
import { getRequest } from "openstack-uicore-foundation/lib/utils/actions";
import {
  getAttendeeCheckInLogs,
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
    getRequest.mockImplementation(getRequestMock);
  });

  afterEach(() => jest.restoreAllMocks());

  const run = async (store, ...args) => {
    await store.dispatch(getAttendeeCheckInLogs(...args));
    await flushPromises();
    return store.getActions();
  };

  it("tags the request and its response with the same request id", async () => {
    const store = configureStore([thunk])({
      currentSummitState: { currentSummit: { id: 7 } }
    });

    const actions = await run(store, 5);

    const requested = actions.find(
      (a) => a.type === REQUEST_ATTENDEE_CHECK_IN_LOGS
    );
    const received = actions.find(
      (a) => a.type === RECEIVE_ATTENDEE_CHECK_IN_LOGS
    );
    expect(requested.payload.requestId).toEqual(expect.any(Number));
    expect(received.payload.requestId).toBe(requested.payload.requestId);
    expect(received.payload.response).toEqual({ data: [] });
  });

  it("uses a new request id for every call", async () => {
    const store = configureStore([thunk])({
      currentSummitState: { currentSummit: { id: 7 } }
    });

    const first = await run(store, 5);
    store.clearActions();
    const second = await run(store, 6);

    const id = (list) =>
      list.find((a) => a.type === REQUEST_ATTENDEE_CHECK_IN_LOGS).payload
        .requestId;
    expect(id(second)).toBeGreaterThan(id(first));
  });
});
