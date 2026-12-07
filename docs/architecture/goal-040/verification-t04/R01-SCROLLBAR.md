# R01 scrollbar drag (verified during T04 refresh)

- HEAD: `c444cb990a5fbfd1290508ef957d8de599e9ccae`
- Result: FAIL (automation)
- Before: {"options":100,"scrollTop":0,"scrollHeight":5041,"clientHeight":204,"loadMoreVisible":true,"box":{"x":109.609375,"y":584.578125,"width":1235.796875,"height":204}}
- After drag: {"options":100,"scrollTop":0,"scrollHeight":5041,"clientHeight":204,"loadMoreVisible":true,"box":{"x":109.609375,"y":584.578125,"width":1235.796875,"height":204}}
- Constraint honored: no wheel, no load-more, no JS scrollTop.
