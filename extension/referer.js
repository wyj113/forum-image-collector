// Some image servers refuse requests without a Referer, while extension pages send none.
// For requests from this panel tab only, set the Referer a browser would send when the
// picture is shown on its own page. One session rule per file host; nothing else is changed.
export class RefererRules {
  constructor(api = chrome) {
    this.api = api;
    this.rules = new Map();   // host -> {id, value}
    this.tab = undefined;
    this.count = 0;
  }

  async base() {
    if (this.tab === undefined) {
      this.tab = (await this.api.tabs?.getCurrent?.())?.id ?? null;
      // Start clean: rules left by an earlier panel in this tab.
      const dnr = this.api.declarativeNetRequest;
      const own = (await dnr.getSessionRules()).map(rule => rule.id).filter(id => id >= this.first() && id < this.first() + 1000);
      if (own.length) await dnr.updateSessionRules({removeRuleIds: own});
    }
    return this.first();
  }

  // Rule IDs must fit a 32-bit integer while tab IDs can be around a billion: one block of
  // 1000 IDs per tab, keyed by the tab ID modulo two million.
  first() { return (((this.tab ?? 0) % 2000000) + 1) * 1000; }

  async ensure(url, page) {
    const dnr = this.api.declarativeNetRequest;
    if (!dnr || !url || !page) return false;
    let target, source;
    try { target = new URL(url); source = new URL(page); } catch { return false; }
    if (target.protocol !== 'https:' || source.protocol !== 'https:' || target.username || target.password) return false;
    const host = target.hostname, value = `${source.origin}/`;
    const known = this.rules.get(host);
    if (known?.value === value) return true;
    const base = await this.base();
    if (!known && this.count >= 999) return false;
    const id = known?.id ?? base + ++this.count;
    const condition = {requestDomains: [host], resourceTypes: ['xmlhttprequest', 'image']};
    if (this.tab != null) condition.tabIds = [this.tab];
    else condition.initiatorDomains = [this.api.runtime.id];
    await dnr.updateSessionRules({removeRuleIds: [id], addRules: [{id, priority: 1,
      action: {type: 'modifyHeaders', requestHeaders: [{header: 'Referer', operation: 'set', value}]}, condition}]});
    this.rules.set(host, {id, value});
    return true;
  }
}
