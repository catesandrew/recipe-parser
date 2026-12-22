import type {
  Descriptions,
  DirectionPiece,
  Measurement,
} from '../model/pieces';

export interface StrippedParentheses {
  parentheses?: string;
  description: string;
}

export interface SplitDescriptions {
  parentheses?: string | null;
  descriptions: string[];
}

export interface Adjustable {
  quantities: (string | undefined)[];
  measurementObjs: Measurement[];
  descriptionObj: Descriptions;
  directions: DirectionPiece[];
}

export interface Adjusted {
  quantities: (string | undefined)[];
  descriptions: string[];
  directions: DirectionPiece[];
}

interface Hooks {
  'description:strip-parentheses': {
    args: [parentheses: string, description: string];
    result: StrippedParentheses;
  };
  'description:split-on-and': {
    args: [descriptions: string[]];
    result: SplitDescriptions;
  };
  'description:split-on-or': {
    args: [descriptions: string[], parentheses: string | null];
    result: SplitDescriptions;
  };
  'adjust:qty-desc-direc': { args: [pieces: Adjustable]; result: Adjusted };
}

type Handler = (...args: unknown[]) => unknown;

// INTERIM: stands in for the Backbone events that the three site parsers, still
// JavaScript, subscribe to with `this.on(...)`. Delete this class once they
// override the template methods of BaseRecipeParser instead.
export class HookBus {
  private readonly handlers = new Map<string, Handler[]>();

  on(event: string, handler: Handler): this {
    this.handlers.set(event, [...(this.handlers.get(event) || []), handler]);
    return this;
  }

  off(event: string): this {
    this.handlers.delete(event);
    return this;
  }

  trigger(event: string, ...args: unknown[]): this {
    for (const handler of this.handlers.get(event) || []) {
      handler.apply(this, args);
    }
    return this;
  }

  // Run the handlers of a hook. Returns the last value one of them passed to the
  // callback without an error, or undefined.
  protected runHook<Name extends keyof Hooks>(
    event: Name,
    ...args: Hooks[Name]['args']
  ): Hooks[Name]['result'] | undefined {
    let result: Hooks[Name]['result'] | undefined;
    this.trigger(
      event,
      ...args,
      (err: unknown, value: Hooks[Name]['result']) => {
        if (!err) {
          result = value;
        }
      },
    );
    return result;
  }
}
