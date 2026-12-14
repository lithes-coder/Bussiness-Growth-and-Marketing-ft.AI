// Mount the route page content once the model and the categories are ready.

import { renderMetaAds, renderCampaign, renderSocial, renderContent, renderLinkedIn } from "./pages-marketing.js?v=8";
import { renderDiscover, renderLeads, renderDashboard, renderQuant } from "./pages-sales.js?v=7";

export function renderPages(model, categories = []) {
  renderDiscover(categories);
  renderLeads(model);
  renderDashboard(model);
  renderMetaAds(model);
  renderCampaign();
  renderSocial();
  renderContent();
  renderLinkedIn();
  renderQuant();
}
