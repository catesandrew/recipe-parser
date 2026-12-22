// The helpers under one name, for the modules that are still JavaScript, the CLI
// and the public `RecipeParser.util`. Typed code imports the focused modules.
import { decodeFractions, substituteFraction } from './parsing/fractions';
import { altMeasurementTerms, substituteDegree } from './parsing/units';
import * as collections from './util/collections';
import * as dom from './util/dom';
import * as fixtures from './util/fixtures';
import * as images from './util/images';
import * as plist from './util/plist';
import * as text from './util/text';

const util = {
  _: collections,
  ...text,
  ...dom,
  ...plist,
  ...images,
  ...fixtures,
  remove: collections.remove,
  descSortByStr: collections.descSortByStr,
  substituteDegree,
  substituteFraction,
  decodeFractions,
  altMeasurementTerms,
};

export = util;
