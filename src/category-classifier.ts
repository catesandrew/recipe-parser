import natural from 'natural';
import goodEats from './data/good-eats';
import { difference, sortBy } from './util/collections';

interface CorpusRecipe {
  categories: string[];
  ingredients: string[];
}

interface CategoryGuess {
  id: string;
  avg: number;
}

interface Model {
  classifier: natural.BayesClassifier;
  // How many times each stemmed ingredient occurs in the corpus.
  counts: Record<string, number>;
  // The most common ingredients, which are ignored.
  common: string[];
}

const corpus: CorpusRecipe[] = Object.values(goodEats);

// code for guessing categories...
const commonWords = new Set([
  'the',
  'be',
  'to',
  'of',
  'and',
  'a',
  'in',
  'that',
  'have',
  'i',
  'it',
  'for',
  'not',
  'on',
  'with',
  'he',
  'as',
  'you',
  'do',
  'at',
  'this',
  'but',
  'his',
  'by',
  'from',
  'they',
  'we',
  'say',
  'her',
  'she',
  'or',
  'an',
  'will',
  'my',
  'one',
  'all',
  'would',
  'there',
  'their',
  'what',
  'so',
  'up',
  'out',
  'if',
  'about',
  'who',
  'get',
  'which',
  'go',
  'me',
  'when',
  'make',
  'can',
  'like',
  'time',
  'no',
  'just',
  'him',
  'know',
  'take',
  'people',
  'into',
  'year',
  'your',
  'good',
  'some',
  'could',
  'them',
  'see',
  'other',
  'than',
  'then',
  'now',
  'look',
  'only',
  'come',
  'its',
  'over',
  'think',
  'also',
  'back',
  'after',
  'use',
  'two',
  'how',
  'our',
  'work',
  'first',
  'well',
  'way',
  'even',
  'new',
  'want',
  'because',
  'any',
  'these',
  'give',
  'day',
  'most',
  'us',
]);

const sum = (nums: number[]) => nums.reduce((memo, num) => memo + num, 0);

// Truncate through a string. The goldens freeze what that does to very small
// numbers: 1e-7 becomes 1, not 0.
const toInt = (num: number) => parseInt(String(num), 10);

function stem(ingredient: string): string {
  return natural.PorterStemmer.tokenizeAndStem(ingredient)
    .filter((word) => !commonWords.has(word) && word.length > 1)
    .join(' ');
}

function stemAll(ingredients: string[]): string[] {
  return ingredients.map(stem).filter(Boolean);
}

function countIngredients(recipes: CorpusRecipe[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const recipe of recipes) {
    for (const ingredient of stemAll(recipe.ingredients)) {
      counts[ingredient] = (counts[ingredient] || 0) + 1;
    }
  }
  return counts;
}

function usableIngredients(
  ingredients: string[],
  { counts, common }: Pick<Model, 'counts' | 'common'>,
): string[] {
  // remove very common top x ingredients, and ingredients with only 1 occurrence
  return difference(stemAll(ingredients), common).filter(
    (ingredient) => counts[ingredient] > 1,
  );
}

function train(): Model {
  const counts = countIngredients(corpus);
  const common = sortBy(Object.keys(counts), (name) => -counts[name]).slice(
    0,
    30,
  );
  const classifier = new natural.BayesClassifier();

  for (const recipe of corpus) {
    const text = usableIngredients(recipe.ingredients, { counts, common }).join(
      ' ',
    );
    for (const category of recipe.categories) {
      if (category) {
        classifier.addDocument(text, category);
      }
    }
  }
  classifier.train();

  return { classifier, counts, common };
}

let model: Model | undefined;

// Training is slow and its result never changes, so do it once, on first use.
function getModel(): Model {
  return (model ??= train());
}

// The scores of each category that is among the best `count` of an ingredient.
function scoreCategories(
  ingredients: string[],
  classifier: natural.BayesClassifier,
  count: number,
): Record<string, number[]> {
  const scores: Record<string, number[]> = {};
  for (const ingredient of ingredients) {
    const best = sortBy(
      classifier.getClassifications(ingredient),
      (item) => -item.value,
    ).slice(0, count);

    for (const { label, value } of best) {
      (scores[label] ||= []).push(toInt(value * 10000000));
    }
  }
  return scores;
}

function bayesianAverage(
  avgNumVotes: number,
  avgRating: number,
  numVotes: number,
  rating: number,
): number {
  return (
    (avgNumVotes * avgRating + numVotes * rating) / (avgNumVotes + numVotes)
  );
}

function rankCategories(
  scores: Record<string, number[]>,
  minCount: number,
): CategoryGuess[] {
  const rated = Object.entries(scores)
    .filter(([, votes]) => votes.length > minCount)
    .map(([id, votes]) => ({
      id,
      numVotes: votes.length,
      rating: sum(votes) / votes.length,
    }));

  // The average number of votes of all items that have numVotes > minCount
  const avgNumVotes = sum(rated.map((item) => item.numVotes)) / rated.length;

  // The average rating of each item (again, of those that have numVotes >
  // minCount). Ratings of 0 do not count.
  const ratings = rated.map((item) => item.rating).filter(Boolean);
  const avgRating = sum(ratings) / ratings.length;

  const guesses = rated.map(({ id, numVotes, rating }) => ({
    id,
    avg: bayesianAverage(avgNumVotes, avgRating, numVotes, rating),
  }));

  return sortBy(guesses, (item) => -item.avg).map(({ id, avg }) => ({
    id,
    avg: toInt(avg),
  }));
}

class CategoryClassifier {
  // The best categories, best first. An ingredient votes for its best 10, and a
  // category needs two votes. The result is empty when no ingredient is usable, or
  // when no votes agree.
  //
  // A single usable ingredient has nothing to agree with, so one vote is enough. That
  // is a weak signal: the result is at most 3 categories, and empty when more than 3
  // share the top score.
  guessCategories(ingredients: string[]): CategoryGuess[] {
    const model = getModel();
    const usable = usableIngredients(ingredients, model);
    const isSingle = usable.length === 1;
    const guesses = rankCategories(
      scoreCategories(usable, model.classifier, 10),
      isSingle ? 0 : 1,
    );
    if (!isSingle) {
      return guesses;
    }

    const tied = guesses.filter(({ avg }) => avg === guesses[0].avg);
    return tied.length > 3 ? [] : guesses.slice(0, 3);
  }
}

export = CategoryClassifier;
