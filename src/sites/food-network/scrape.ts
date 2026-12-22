import { createScraper } from '../scraper';
import { extract } from './extractor';
import { mapPage } from './mapper';

const scraper = createScraper(extract, mapPage);

export = scraper;
