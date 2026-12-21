import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import configureStore from "redux-mock-store";
import CheckInLogPanel from "../check-in-log-panel";
import {
  getAttendeeCheckInLogs,
  exportAttendeeCheckInLogs
} from "../../../../actions/attendee-check-in-log-actions";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("../../../../actions/attendee-check-in-log-actions", () => ({
  __esModule: true,
  getAttendeeCheckInLogs: jest.fn(() => ({ type: "TEST_GET_LOGS" })),
  exportAttendeeCheckInLogs: jest.fn(() => ({ type: "TEST_EXPORT_LOGS" })),
  clearAttendeeCheckInLogs: jest.fn(() => ({ type: "TEST_CLEAR_LOGS" }))
}));

jest.mock("openstack-uicore-foundation/lib/components/sections/panel", () => ({
  __esModule: true,
  default: ({ children }) => <div>{children}</div>
}));
jest.mock(
  "openstack-uicore-foundation/lib/components/free-text-search",
  () => ({
    __esModule: true,
    default: () => null
  })
);
jest.mock("openstack-uicore-foundation/lib/components/table", () => ({
  __esModule: true,
  default: () => null
}));
jest.mock("openstack-uicore-foundation/lib/components/inputs/dropdown", () => ({
  __esModule: true,
  default: () => null
}));
// plain input: the value typed is the epoch the picker would report
jest.mock(
  "openstack-uicore-foundation/lib/components/inputs/datetimepicker",
  () => ({
    __esModule: true,
    default: ({ id, onChange }) => {
      // eslint-disable-next-line global-require
      const mockMoment = require("moment-timezone");
      return (
        <input
          data-testid={id}
          onChange={(ev) =>
            onChange({
              target: {
                value: ev.target.value
                  ? mockMoment.unix(Number(ev.target.value))
                  : null
              }
            })
          }
        />
      );
    }
  })
);

const EPOCH_FROM = 1700000000;

const renderPanel = () => {
  const store = configureStore([])({
    attendeeCheckInLogState: {
      logs: [],
      currentPage: 1,
      lastPage: 1,
      perPage: 10,
      order: "created",
      orderDir: -1,
      term: "",
      totalLogs: 0
    }
  });
  return render(
    <Provider store={store}>
      <CheckInLogPanel attendeeId={5} refreshKey="k" open onToggle={() => {}} />
    </Provider>
  );
};

const lastExportFilters = () => exportAttendeeCheckInLogs.mock.calls.at(-1)[4];

describe("CheckInLogPanel export", () => {
  beforeEach(() => {
    getAttendeeCheckInLogs.mockClear();
    exportAttendeeCheckInLogs.mockClear();
  });

  it("exports the applied filters, not the unapplied date inputs", () => {
    renderPanel();
    expect(getAttendeeCheckInLogs).toHaveBeenCalledTimes(1);

    // pick a date but do not apply it
    fireEvent.change(screen.getByTestId("checkInLogDateFrom"), {
      target: { value: String(EPOCH_FROM) }
    });
    fireEvent.click(screen.getByText("general.export"));

    expect(lastExportFilters().dateFilter).toEqual([0, 0]);

    // apply, now the export follows the displayed logs
    fireEvent.click(screen.getByText("check_in_log_panel.apply_filters"));
    expect(getAttendeeCheckInLogs).toHaveBeenCalledTimes(2);
    expect(getAttendeeCheckInLogs.mock.calls[1][6].dateFilter).toEqual([
      EPOCH_FROM,
      0
    ]);

    fireEvent.click(screen.getByText("general.export"));
    expect(lastExportFilters().dateFilter).toEqual([EPOCH_FROM, 0]);
  });
});
