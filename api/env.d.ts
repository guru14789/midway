// Minimal ambient Node process typing for Vercel serverless transpilation when compilerOptions.types is empty
declare namespace NodeJS {
  interface ProcessEnv {
    [key: string]: string | undefined;
  }
  interface Process {
    env: ProcessEnv;
  }
}
declare var process: NodeJS.Process;
