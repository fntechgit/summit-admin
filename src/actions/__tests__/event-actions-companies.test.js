import flushPromises from "flush-promises";
import * as methods from "../../utils/methods";
import { queryAllCompanies, querySubmitterCompany } from "../event-actions";

jest.mock("lodash/debounce", () => (fn) => fn);

describe("member company lookups", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.API_BASE_URL = "https://api.test";
    jest.spyOn(methods, "getAccessTokenSafely").mockResolvedValue("TOKEN");
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ data: [{ company: "FNTECH" }] })
      })
    );
  });

  const memberCompanyUrls = () =>
    global.fetch.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes("/members/all/companies"));

  it("querySubmitterCompany reads member companies from the authenticated route", async () => {
    const callback = jest.fn();

    await querySubmitterCompany("FN", callback);
    await flushPromises();

    const [url] = memberCompanyUrls();
    expect(url).toContain("https://api.test/api/v1/members/all/companies?");
    expect(url).toContain("access_token=TOKEN");
    expect(callback).toHaveBeenCalledWith([{ id: "FNTECH", name: "FNTECH" }]);
  });

  it("queryAllCompanies reads member companies from the authenticated route", async () => {
    await queryAllCompanies("FN", jest.fn());
    await flushPromises();

    const urls = memberCompanyUrls();
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("https://api.test/api/v1/members/all/companies?");
    expect(urls[0]).toContain("access_token=TOKEN");
  });

  it("no longer calls the anonymous member companies route", async () => {
    await querySubmitterCompany("FN", jest.fn());
    await queryAllCompanies("FN", jest.fn());
    await flushPromises();

    expect(
      global.fetch.mock.calls.some(([url]) =>
        String(url).includes("/api/public/v1/members")
      )
    ).toBe(false);
  });
});
