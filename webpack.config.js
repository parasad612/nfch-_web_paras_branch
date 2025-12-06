const { EsbuildPlugin } = require('esbuild-loader')

module.exports = {
  module: {
    rules: [
      // Use esbuild to compile JavaScript & TypeScript
      {
        // Match `.js`, `.jsx`, `.ts` or `.tsx` files
        test: /\.[jt]sx?$/,
        loader: 'esbuild-loader',
        options: {
          target: 'es2015'
        }
      },
      // Other rules...
    ],
  },
  optimization: {
    minimizer: [
      new EsbuildPlugin({
        target: 'es2015'  // Syntax to transpile to (see options 'es2015')
      })
    ]
  },
}